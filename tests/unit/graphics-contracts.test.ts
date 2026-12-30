import {
    describe,
    expect,
    it
} from "vitest";

import {
    DEFAULT_GRAPHICS_CONFIGURATION,
    createGraphicsConfiguration,
    createEmptyRenderFrame,
    type GraphicsBackend,
    type GraphicsLifecycleState,
    type GraphicsViewport,
    type GraphicsCapabilities,
    type GraphicsRenderer,
    type RenderCharacter,
    type RenderParticle,
    type RenderFrame
} from "@patico/renderer";

describe("Graphics contracts: defaults", () => {
    it("prefers WebGL", () => {
        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.preferredBackend
        ).toBe("webgl");
    });

    it("uses transparent background", () => {
        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.backgroundAlpha
        ).toBe(0);
    });

    it("disables antialiasing", () => {
        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.antialias
        ).toBe(false);
    });

    it("preserves pixel-art sampling", () => {
        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.textureSampling
        ).toBe("nearest");
    });

    it("enables automatic density", () => {
        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.autoDensity
        ).toBe(true);
    });

    it("prefers low power", () => {
        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.powerPreference
        ).toBe("low-power");
    });

    it("limits device resolution", () => {
        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.maxResolution
        ).toBe(2);
    });

    it("defines a character budget", () => {
        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.maxCharacters
        ).toBe(32);
    });

    it("defines a particle budget", () => {
        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.maxParticles
        ).toBe(256);
    });

    it("freezes default configuration", () => {
        expect(
            Object.isFrozen(DEFAULT_GRAPHICS_CONFIGURATION)
        ).toBe(true);
    });
});

describe("Graphics contracts: configuration", () => {
    it("creates default configuration", () => {
        expect(createGraphicsConfiguration()).toEqual(
            DEFAULT_GRAPHICS_CONFIGURATION
        );
    });

    it("creates an independent configuration", () => {
        expect(createGraphicsConfiguration()).not.toBe(
            DEFAULT_GRAPHICS_CONFIGURATION
        );
    });

    it.each<GraphicsBackend>([
        "canvas2d",
        "webgl",
        "webgpu"
    ])("accepts backend %s", (backend) => {
        expect(
            createGraphicsConfiguration({
                preferredBackend: backend
            }).preferredBackend
        ).toBe(backend);
    });

    it("supports character budget overrides", () => {
        expect(
            createGraphicsConfiguration({
                maxCharacters: 12
            }).maxCharacters
        ).toBe(12);
    });

    it("supports particle budget overrides", () => {
        expect(
            createGraphicsConfiguration({
                maxParticles: 128
            }).maxParticles
        ).toBe(128);
    });

    it("supports resolution overrides", () => {
        expect(
            createGraphicsConfiguration({
                maxResolution: 1.5
            }).maxResolution
        ).toBe(1.5);
    });

    it("preserves unspecified defaults", () => {
        const configuration =
            createGraphicsConfiguration({
                maxCharacters: 8
            });

        expect(configuration.backgroundAlpha).toBe(0);
        expect(configuration.antialias).toBe(false);
        expect(configuration.textureSampling).toBe("nearest");
    });

    it("does not mutate defaults", () => {
        createGraphicsConfiguration({
            maxCharacters: 8,
            maxParticles: 16
        });

        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.maxCharacters
        ).toBe(32);

        expect(
            DEFAULT_GRAPHICS_CONFIGURATION.maxParticles
        ).toBe(256);
    });
});

describe("Graphics contracts: frames", () => {
    it("creates an empty initial frame", () => {
        expect(createEmptyRenderFrame()).toEqual({
            sequence: 0,
            elapsedSeconds: 0,
            interpolation: 0,
            characters: [],
            particles: []
        });
    });

    it("preserves frame sequence", () => {
        expect(
            createEmptyRenderFrame(120).sequence
        ).toBe(120);
    });

    it("preserves elapsed seconds", () => {
        expect(
            createEmptyRenderFrame(120, 2).elapsedSeconds
        ).toBe(2);
    });

    it("creates independent character arrays", () => {
        expect(
            createEmptyRenderFrame().characters
        ).not.toBe(
            createEmptyRenderFrame().characters
        );
    });

    it("creates independent particle arrays", () => {
        expect(
            createEmptyRenderFrame().particles
        ).not.toBe(
            createEmptyRenderFrame().particles
        );
    });

    it("creates independent frames", () => {
        expect(
            createEmptyRenderFrame()
        ).not.toBe(createEmptyRenderFrame());
    });

    it("represents character and particle data", () => {
        const character: RenderCharacter = {
            instanceId: "instance-1",
            definitionId: "duck-yellow",
            textureId: "duck-walk",
            frameIndex: 2,
            x: 120,
            y: 500,
            width: 32,
            height: 32,
            facing: 1,
            opacity: 1,
            visible: true,
            layer: 10
        };

        const particle: RenderParticle = {
            instanceId: "particle-1",
            textureId: "leaf",
            x: 80,
            y: 100,
            width: 8,
            height: 8,
            rotation: 0.5,
            opacity: 0.8,
            visible: true,
            layer: 5
        };

        const frame: RenderFrame = {
            sequence: 60,
            elapsedSeconds: 1,
            interpolation: 0.5,
            characters: [character],
            particles: [particle]
        };

        expect(frame.characters).toHaveLength(1);
        expect(frame.particles).toHaveLength(1);
        expect(frame.characters[0]?.frameIndex).toBe(2);
        expect(frame.particles[0]?.rotation).toBe(0.5);
    });
});

describe("Graphics contracts: structural compatibility", () => {
    it("represents logical viewport dimensions", () => {
        const viewport: GraphicsViewport = {
            width: 1920,
            height: 1080,
            resolution: 1.5
        };

        expect(viewport.width).toBe(1920);
        expect(viewport.height).toBe(1080);
        expect(viewport.resolution).toBe(1.5);
    });

    it("represents backend capabilities", () => {
        const capabilities: GraphicsCapabilities = {
            backend: "webgl",
            hardwareAccelerated: true,
            transparency: true,
            maxTextureSize: 4096
        };

        expect(capabilities.backend).toBe("webgl");
        expect(capabilities.transparency).toBe(true);
    });

    it("supports an independent renderer implementation", () => {
        const state: GraphicsLifecycleState = "created";

        const renderer: GraphicsRenderer = {
            state,
            canvas: null,
            capabilities: null,
            viewport: null,
            initialize: async () => {},
            resize: () => {},
            render: () => {},
            suspend: () => {},
            resume: () => {},
            destroy: async () => {}
        };

        expect(renderer.state).toBe("created");
        expect(renderer.canvas).toBeNull();
        expect(renderer.capabilities).toBeNull();
        expect(renderer.viewport).toBeNull();
    });
});
