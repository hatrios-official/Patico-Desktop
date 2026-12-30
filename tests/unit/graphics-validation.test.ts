import {
    describe,
    expect,
    it
} from "vitest";

import {
    createGraphicsConfiguration,
    createEmptyRenderFrame,
    validateGraphicsConfiguration,
    validateGraphicsViewport,
    normalizeGraphicsViewport,
    validateRenderCharacter,
    validateRenderParticle,
    validateRenderFrame,
    type GraphicsConfiguration,
    type GraphicsViewport,
    type RenderCharacter,
    type RenderParticle,
    type RenderFrame
} from "@patico/renderer";

const configuration = createGraphicsConfiguration();

const viewport: GraphicsViewport = {
    width: 1920,
    height: 1080,
    resolution: 1.5
};

const character: RenderCharacter = {
    instanceId: "character-1",
    definitionId: "duck-yellow",
    textureId: "duck-walk",
    frameIndex: 0,
    x: 10,
    y: 20,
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
    x: 10,
    y: 20,
    width: 8,
    height: 8,
    rotation: 0,
    opacity: 0.5,
    visible: true,
    layer: 5
};

function frame(
    overrides: Partial<RenderFrame> = {}
): RenderFrame {
    return {
        ...createEmptyRenderFrame(),
        characters: [character],
        particles: [particle],
        ...overrides
    };
}

describe("Graphics validation: configuration", () => {
    it("accepts defaults", () => {
        expect(() =>
            validateGraphicsConfiguration(configuration)
        ).not.toThrow();
    });

    it.each<Partial<GraphicsConfiguration>>([
        { preferredBackend: "canvas2d" },
        { preferredBackend: "webgpu" },
        { textureSampling: "linear" },
        { powerPreference: "default" },
        { powerPreference: "high-performance" },
        { backgroundAlpha: 1 },
        { maxResolution: 1 },
        { maxResolution: 4 },
        { maxCharacters: 0 },
        { maxParticles: 0 },
        { antialias: true },
        { autoDensity: false }
    ])("accepts configuration %j", (overrides) => {
        expect(() =>
            validateGraphicsConfiguration(
                createGraphicsConfiguration(overrides)
            )
        ).not.toThrow();
    });

    it.each([
        { preferredBackend: "invalid" },
        { textureSampling: "invalid" },
        { powerPreference: "invalid" },
        { backgroundAlpha: -0.1 },
        { backgroundAlpha: 1.1 },
        { backgroundAlpha: NaN },
        { backgroundAlpha: Infinity },
        { maxResolution: 0 },
        { maxResolution: 4.1 },
        { maxResolution: Infinity },
        { maxCharacters: -1 },
        { maxCharacters: 1.5 },
        { maxCharacters: NaN },
        { maxCharacters: Number.MAX_SAFE_INTEGER + 1 },
        { maxParticles: -1 },
        { maxParticles: 1.5 },
        { maxParticles: Infinity },
        { antialias: "false" },
        { autoDensity: 1 }
    ])("rejects configuration %j", (overrides) => {
        const invalid = {
            ...configuration,
            ...overrides
        } as GraphicsConfiguration;

        expect(() =>
            validateGraphicsConfiguration(invalid)
        ).toThrow();
    });
});

describe("Graphics validation: viewport", () => {
    it("accepts valid viewport", () => {
        expect(() =>
            validateGraphicsViewport(viewport)
        ).not.toThrow();
    });

    it.each([
        { width: 0 },
        { width: -1 },
        { width: 1.5 },
        { width: NaN },
        { width: Infinity },
        { height: 0 },
        { height: -1 },
        { height: 1.5 },
        { height: Infinity },
        { resolution: 0 },
        { resolution: -1 },
        { resolution: NaN },
        { resolution: Infinity }
    ])("rejects viewport %j", (overrides) => {
        expect(() =>
            validateGraphicsViewport({
                ...viewport,
                ...overrides
            })
        ).toThrow(RangeError);
    });

    it("preserves resolution below limit", () => {
        expect(
            normalizeGraphicsViewport(
                viewport,
                configuration
            )
        ).toEqual(viewport);
    });

    it("caps excessive resolution", () => {
        expect(
            normalizeGraphicsViewport(
                { ...viewport, resolution: 3 },
                configuration
            ).resolution
        ).toBe(2);
    });

    it("preserves fractional device resolution", () => {
        expect(
            normalizeGraphicsViewport(
                { ...viewport, resolution: 0.75 },
                configuration
            ).resolution
        ).toBe(0.75);
    });

    it("does not mutate original viewport", () => {
        const original = {
            ...viewport,
            resolution: 3
        };

        normalizeGraphicsViewport(
            original,
            configuration
        );

        expect(original.resolution).toBe(3);
    });

    it("returns an independent viewport", () => {
        expect(
            normalizeGraphicsViewport(
                viewport,
                configuration
            )
        ).not.toBe(viewport);
    });
});

describe("Graphics validation: characters", () => {
    it("accepts valid character", () => {
        expect(() =>
            validateRenderCharacter(character)
        ).not.toThrow();
    });

    it.each<Partial<RenderCharacter>>([
        { x: -100 },
        { y: -100 },
        { facing: -1 },
        { opacity: 0 },
        { visible: false },
        { layer: -1 },
        { frameIndex: 120 },
        { width: 0.5 }
    ])("accepts character %j", (overrides) => {
        expect(() =>
            validateRenderCharacter({
                ...character,
                ...overrides
            })
        ).not.toThrow();
    });

    it.each([
        { instanceId: "" },
        { instanceId: "   " },
        { instanceId: 1 },
        { definitionId: "" },
        { textureId: "" },
        { x: NaN },
        { y: Infinity },
        { width: 0 },
        { width: -1 },
        { height: NaN },
        { height: Infinity },
        { opacity: -1 },
        { opacity: 2 },
        { opacity: NaN },
        { facing: 0 },
        { facing: 2 },
        { frameIndex: -1 },
        { frameIndex: 0.5 },
        { frameIndex: Infinity },
        { visible: "true" },
        { layer: NaN }
    ])("rejects character %j", (overrides) => {
        expect(() =>
            validateRenderCharacter({
                ...character,
                ...overrides
            } as RenderCharacter)
        ).toThrow();
    });
});

describe("Graphics validation: particles", () => {
    it("accepts valid particle", () => {
        expect(() =>
            validateRenderParticle(particle)
        ).not.toThrow();
    });

    it.each<Partial<RenderParticle>>([
        { rotation: -Math.PI },
        { rotation: Math.PI * 4 },
        { x: -100 },
        { y: -100 },
        { opacity: 0 },
        { opacity: 1 },
        { visible: false }
    ])("accepts particle %j", (overrides) => {
        expect(() =>
            validateRenderParticle({
                ...particle,
                ...overrides
            })
        ).not.toThrow();
    });

    it.each([
        { rotation: NaN },
        { rotation: Infinity },
        { instanceId: "" },
        { textureId: "" },
        { width: 0 },
        { height: -1 },
        { x: Infinity },
        { y: NaN },
        { opacity: 2 },
        { visible: 1 },
        { layer: Infinity }
    ])("rejects particle %j", (overrides) => {
        expect(() =>
            validateRenderParticle({
                ...particle,
                ...overrides
            } as RenderParticle)
        ).toThrow();
    });
});

describe("Graphics validation: frames", () => {
    it("accepts empty frame", () => {
        expect(() =>
            validateRenderFrame(
                createEmptyRenderFrame(),
                configuration
            )
        ).not.toThrow();
    });

    it("accepts populated frame", () => {
        expect(() =>
            validateRenderFrame(frame(), configuration)
        ).not.toThrow();
    });

    it.each<Partial<RenderFrame>>([
        { sequence: 120 },
        { elapsedSeconds: 100 },
        { interpolation: 0 },
        { interpolation: 0.5 },
        { interpolation: 1 }
    ])("accepts frame %j", (overrides) => {
        expect(() =>
            validateRenderFrame(
                frame(overrides),
                configuration
            )
        ).not.toThrow();
    });

    it.each([
        { sequence: -1 },
        { sequence: 0.5 },
        { sequence: Infinity },
        { elapsedSeconds: -1 },
        { elapsedSeconds: NaN },
        { elapsedSeconds: Infinity },
        { interpolation: -0.1 },
        { interpolation: 1.1 },
        { interpolation: NaN },
        { characters: null },
        { particles: null }
    ])("rejects frame %j", (overrides) => {
        expect(() =>
            validateRenderFrame(
                {
                    ...frame(),
                    ...overrides
                } as RenderFrame,
                configuration
            )
        ).toThrow();
    });

    it("rejects excessive character count", () => {
        expect(() =>
            validateRenderFrame(
                frame(),
                createGraphicsConfiguration({
                    maxCharacters: 0
                })
            )
        ).toThrow("Character budget exceeded");
    });

    it("rejects excessive particle count", () => {
        expect(() =>
            validateRenderFrame(
                frame(),
                createGraphicsConfiguration({
                    maxParticles: 0
                })
            )
        ).toThrow("Particle budget exceeded");
    });

    it("rejects duplicate character instances", () => {
        expect(() =>
            validateRenderFrame(
                frame({
                    characters: [character, character]
                }),
                configuration
            )
        ).toThrow("Duplicate instance");
    });

    it("rejects duplicate particle instances", () => {
        expect(() =>
            validateRenderFrame(
                frame({
                    particles: [particle, particle]
                }),
                configuration
            )
        ).toThrow("Duplicate instance");
    });

    it("rejects cross-category instance collision", () => {
        expect(() =>
            validateRenderFrame(
                frame({
                    particles: [{
                        ...particle,
                        instanceId: character.instanceId
                    }]
                }),
                configuration
            )
        ).toThrow("Duplicate instance");
    });

    it("allows repeated character definitions", () => {
        expect(() =>
            validateRenderFrame(
                frame({
                    characters: [
                        character,
                        {
                            ...character,
                            instanceId: "character-2"
                        }
                    ]
                }),
                configuration
            )
        ).not.toThrow();
    });

    it("accepts exact resource budgets", () => {
        const characters = Array.from(
            { length: 32 },
            (_, index) => ({
                ...character,
                instanceId: `character-${index}`
            })
        );

        const particles = Array.from(
            { length: 256 },
            (_, index) => ({
                ...particle,
                instanceId: `particle-${index}`
            })
        );

        expect(() =>
            validateRenderFrame(
                frame({ characters, particles }),
                configuration
            )
        ).not.toThrow();
    });

    it("does not mutate frame data", () => {
        const original = frame();
        const before = JSON.stringify(original);

        validateRenderFrame(
            original,
            configuration
        );

        expect(JSON.stringify(original)).toBe(before);
    });
});
