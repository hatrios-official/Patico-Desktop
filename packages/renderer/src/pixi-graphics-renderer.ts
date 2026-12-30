import {
    readWebGLDeviceLimits,
    deriveGraphicsDeviceBudget
} from "./graphics-device-limits";

import type {
    Application,
    WebGLRenderer
} from "pixi.js";

import type {
    GraphicsCapabilities,
    GraphicsConfiguration,
    GraphicsLifecycleState,
    GraphicsRenderer,
    GraphicsViewport,
    RenderFrame
} from "./graphics-contracts";

import {
    GraphicsLifecycle
} from "./graphics-lifecycle";

import {
    validateRenderFrame
} from "./graphics-validation";

import {
    planGraphicsSurface
} from "./graphics-budget";

import {
    initializePixiApplication,
    destroyPixiApplication
} from "./pixi-application";

import type {
    PixiApplicationFactory
} from "./pixi-application";

import {
    requireGraphicsResources
} from "./graphics-resources";

import type {
    GraphicsResources
} from "./graphics-resources";

/**
 * Owns a single manually scheduled PixiJS application.
 *
 * Entity rendering is intentionally deferred until
 * the texture and scene management implementation.
 */
export class PixiGraphicsRenderer implements GraphicsRenderer {
    private readonly lifecycle = new GraphicsLifecycle();

    private application: Application | null = null;

    private currentCanvas: HTMLCanvasElement | null = null;

    private currentCapabilities: GraphicsCapabilities | null = null;

    private currentViewport: GraphicsViewport | null = null;

    private resources: GraphicsResources | null = null;

    private initializationTask: Promise<void> | null = null;

    private destructionTask: Promise<void> | null = null;

    constructor(
        private readonly factory?: PixiApplicationFactory
    ) {}

    get state(): GraphicsLifecycleState {
        return this.lifecycle.state;
    }

    get canvas(): HTMLCanvasElement | null {
        return this.currentCanvas;
    }

    get capabilities(): GraphicsCapabilities | null {
        return this.currentCapabilities;
    }

    get viewport(): GraphicsViewport | null {
        return this.currentViewport;
    }

    get failure(): unknown {
        return this.lifecycle.failure;
    }

    async initialize(
        viewport: GraphicsViewport,
        configuration: GraphicsConfiguration
    ): Promise<void> {
        const settings = Object.freeze({
            ...configuration
        });

        const normalized = planGraphicsSurface(
            viewport,
            settings
        ).viewport;

        this.lifecycle.initialize();

        const task = this.initializeApplication(
            normalized,
            settings
        );

        this.initializationTask = task;

        try {
            await task;
        } finally {
            this.initializationTask = null;
        }
    }

    private async initializeApplication(
        viewport: GraphicsViewport,
        configuration: GraphicsConfiguration
    ): Promise<void> {
        try {
            const application =
                await initializePixiApplication(
                    {
                        width: 64,
                        height: 64,
                        resolution: 1
                    },
                    configuration,
                    this.factory
                );

            // Ownership is transferred immediately.
            // Destruction waits for this task to settle.
            this.application = application;

            if (this.state === "destroying") {
                throw new Error(
                    "Graphics initialization interrupted by destruction"
                );
            }

            // The application adapter has already verified
            // that the selected backend is WebGL.
            const renderer =
                application.renderer as WebGLRenderer;

            const gl = renderer.gl;

            const deviceLimits = readWebGLDeviceLimits(gl);

            const deviceBudget =
                deriveGraphicsDeviceBudget(deviceLimits);

            const effectiveViewport = planGraphicsSurface(
                viewport,
                configuration,
                deviceBudget
            ).viewport;

            renderer.resize(
                effectiveViewport.width,
                effectiveViewport.height,
                effectiveViewport.resolution
            );

            const maxTextureSize =
                deviceLimits.maxTextureSize;

            const canvas = application.canvas as HTMLCanvasElement;

            canvas.style.background = "transparent";

            canvas.style.imageRendering =
                configuration.textureSampling === "nearest"
                    ? "pixelated"
                    : "auto";

            canvas.style.pointerEvents = "none";

            const capabilities: GraphicsCapabilities =
                Object.freeze({
                    backend: "webgl",

                    // WebGL availability alone does not
                    // establish physical GPU acceleration.
                    hardwareAccelerated: false,

                    transparency:
                        gl.getContextAttributes()?.alpha === true,

                    maxTextureSize
                });

            this.currentCanvas = canvas;
            this.currentCapabilities = capabilities;
            this.currentViewport = effectiveViewport;
            this.resources = Object.freeze({
                application,
                configuration,
                deviceBudget
            });

            this.lifecycle.markReady();

        } catch (error) {
            if (this.state === "destroying") {
                // The destruction task owns pending cleanup.
                throw error;
            }

            let failure: unknown = error;

            try {
                this.releaseApplication();
            } catch (cleanupError) {
                failure = new AggregateError(
                    [error, cleanupError],
                    "Graphics initialization and cleanup failed"
                );
            }

            this.lifecycle.fail(failure);

            throw failure;
        }
    }


    resize(viewport: GraphicsViewport): void {
        this.lifecycle.assertCanResize();

        const {
            application,
            configuration,
            deviceBudget
        } = requireGraphicsResources(this.resources);

        // Preventive validation must not invalidate
        // an otherwise operational renderer.
        const effectiveViewport = planGraphicsSurface(
            viewport,
            configuration,
            deviceBudget
        ).viewport;

        try {
            application.renderer.resize(
                effectiveViewport.width,
                effectiveViewport.height,
                effectiveViewport.resolution
            );

            this.currentViewport = effectiveViewport;

        } catch (error) {
            this.lifecycle.fail(error);
            throw error;
        }
    }

    render(frame: RenderFrame): void {
        this.lifecycle.assertCanRender();

        const { application, configuration } =
            requireGraphicsResources(this.resources);

        validateRenderFrame(
            frame,
            configuration
        );

        // Do not silently discard entity data before
        // the scene renderer is implemented.
        if (
            frame.characters.length !== 0 ||
            frame.particles.length !== 0
        ) {
            throw new Error(
                "Entity rendering is not implemented"
            );
        }

        try {
            application.render();
        } catch (error) {
            this.lifecycle.fail(error);
            throw error;
        }
    }

    suspend(): void {
        this.lifecycle.suspend();
    }

    resume(): void {
        this.lifecycle.resume();
    }

    destroy(): Promise<void> {
        if (this.destructionTask !== null) {
            return this.destructionTask;
        }

        if (this.lifecycle.isTerminal) {
            return Promise.resolve();
        }

        this.lifecycle.beginDestroy();

        // Schedule cleanup after the promise is published,
        // so concurrent calls share the same operation.
        const task = Promise.resolve().then(
            () => this.destroyApplication()
        );

        this.destructionTask = task;

        return task;
    }

    private async destroyApplication(): Promise<void> {
        try {
            if (this.initializationTask !== null) {
                try {
                    await this.initializationTask;
                } catch {
                    // Initialization reports its own failure.
                    // Cleanup must continue.
                }
            }

            this.releaseApplication();

            this.lifecycle.completeDestroy();

        } catch (error) {
            this.lifecycle.fail(error);
            throw error;

        } finally {
            this.destructionTask = null;
        }
    }

    private releaseApplication(): void {
        const application = this.application;

        // Clear ownership before invoking external cleanup.
        // Never destroy the same application twice.
        this.application = null;
        this.currentCanvas = null;
        this.currentCapabilities = null;
        this.currentViewport = null;
        this.resources = null;

        if (application !== null) {
            destroyPixiApplication(application);
        }
    }
}
