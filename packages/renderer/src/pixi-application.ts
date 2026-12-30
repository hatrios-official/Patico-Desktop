/// <reference path="./pixi-csp.d.ts" />

import type {
    Application,
    ApplicationOptions
} from "pixi.js";

import type {
    GraphicsConfiguration,
    GraphicsViewport
} from "./graphics-contracts";

import { planGraphicsSurface } from "./graphics-budget";

/**
 * Converts validated logical graphics configuration
 * into PixiJS initialization options.
 *
 * This implementation intentionally supports WebGL only.
 */
export function createPixiApplicationOptions(
    viewport: GraphicsViewport,
    configuration: GraphicsConfiguration
): Partial<ApplicationOptions> {
    const normalized = planGraphicsSurface(
        viewport,
        configuration
    ).viewport;

    if (configuration.preferredBackend !== "webgl") {
        throw new Error(
            "Pixi application requires WebGL"
        );
    }

    return {
        width: normalized.width,
        height: normalized.height,
        resolution: normalized.resolution,
        autoDensity: configuration.autoDensity,
        backgroundAlpha: configuration.backgroundAlpha,
        antialias: configuration.antialias,
        ...(configuration.powerPreference === "default"
            ? {}
            : {
                powerPreference: configuration.powerPreference
            }),
        preference: ["webgl"],
        autoStart: false,
        sharedTicker: false
    };
}

/**
 * Minimal application factory boundary.
 * PixiJS is loaded only when explicitly requested.
 */
export interface PixiApplicationFactory {
    create(): Promise<Application>;
    isWebGL(application: Application): boolean;
}

export async function loadPixiApplicationFactory():
    Promise<PixiApplicationFactory> {

    // PixiJS compatibility implementation for strict CSP.
    // Does not enable unsafe-eval in the host policy.
    await import("pixi.js/unsafe-eval");

    const {
        Application,
        WebGLRenderer
    } = await import("pixi.js");

    return {
        async create(): Promise<Application> {
            return new Application();
        },

        isWebGL(application: Application): boolean {
            return application.renderer instanceof WebGLRenderer;
        }
    };
}

/**
 * Initializes a manually scheduled PixiJS application.
 * The caller owns the returned application.
 */
export async function initializePixiApplication(
    viewport: GraphicsViewport,
    configuration: GraphicsConfiguration,
    factory?: PixiApplicationFactory
): Promise<Application> {
    const options = createPixiApplicationOptions(
        viewport,
        configuration
    );

    const selectedFactory =
        factory ?? await loadPixiApplicationFactory();

    const application = await selectedFactory.create();

    try {
        await application.init(options);

        if (!selectedFactory.isWebGL(application)) {
            throw new Error(
                "Unexpected Pixi graphics backend"
            );
        }

        application.ticker.stop();

        return application;

    } catch (error) {
        try {
            application.destroy(
                { removeView: true },
                { children: true }
            );
        } catch (cleanupError) {
            throw new AggregateError(
                [error, cleanupError],
                "Pixi initialization and cleanup failed"
            );
        }

        throw error;
    }
}

/**
 * Releases an initialized application owned by the caller.
 */
export function destroyPixiApplication(
    application: Application
): void {
    application.destroy(
        { removeView: true },
        { children: true }
    );
}
