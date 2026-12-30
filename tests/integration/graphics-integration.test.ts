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
    validateRenderFrame,
    GraphicsLifecycle,
    GraphicsLifecycleError,
    type GraphicsConfiguration,
    type GraphicsViewport,
    type RenderCharacter,
    type RenderParticle,
    type RenderFrame
} from "@patico/renderer";

function character(
    index: number,
    overrides: Partial<RenderCharacter> = {}
): RenderCharacter {
    return {
        instanceId: `character-${index}`,
        definitionId: "duck-yellow",
        textureId: "duck-walk",
        frameIndex: 0,
        x: 0,
        y: 0,
        width: 32,
        height: 32,
        facing: 1,
        opacity: 1,
        visible: true,
        layer: 10,
        ...overrides
    };
}

function particle(
    index: number,
    overrides: Partial<RenderParticle> = {}
): RenderParticle {
    return {
        instanceId: `particle-${index}`,
        textureId: "leaf",
        x: 0,
        y: 0,
        width: 8,
        height: 8,
        rotation: 0,
        opacity: 0.5,
        visible: true,
        layer: 5,
        ...overrides
    };
}

function ready(): GraphicsLifecycle {
    const lifecycle = new GraphicsLifecycle();

    lifecycle.initialize();
    lifecycle.markReady();

    return lifecycle;
}

function makeFrame(
    sequence = 0,
    characterCount = 1,
    particleCount = 1
): RenderFrame {
    return {
        ...createEmptyRenderFrame(),
        sequence,
        elapsedSeconds: sequence / 60,
        interpolation: 0.5,

        characters: Array.from(
            { length: characterCount },
            (_, index) => character(index)
        ),

        particles: Array.from(
            { length: particleCount },
            (_, index) => particle(index)
        )
    };
}

// Test harness only.
// No GPU, DOM or production renderer is instantiated.
function submitFrame(
    lifecycle: GraphicsLifecycle,
    frame: RenderFrame,
    configuration: GraphicsConfiguration
): void {
    lifecycle.assertCanRender();
    validateRenderFrame(frame, configuration);
}

function resize(
    lifecycle: GraphicsLifecycle,
    viewport: GraphicsViewport,
    configuration: GraphicsConfiguration
): GraphicsViewport {
    lifecycle.assertCanResize();

    return normalizeGraphicsViewport(
        viewport,
        configuration
    );
}

const configuration = createGraphicsConfiguration();

describe("Graphics integration: initialization", () => {
    it("validates configuration before readiness", () => {
        const lifecycle = new GraphicsLifecycle();

        validateGraphicsConfiguration(configuration);

        lifecycle.initialize();
        lifecycle.markReady();

        expect(lifecycle.canRender).toBe(true);
    });

    it("rejects invalid configuration before initialization", () => {
        const lifecycle = new GraphicsLifecycle();

        expect(() =>
            validateGraphicsConfiguration({
                ...configuration,
                maxResolution: 0
            })
        ).toThrow();

        expect(lifecycle.state).toBe("created");
    });

    it("normalizes viewport before frame submission", () => {
        const lifecycle = ready();

        const viewport = resize(
            lifecycle,
            {
                width: 1920,
                height: 1080,
                resolution: 3
            },
            configuration
        );

        expect(viewport.resolution).toBe(2);

        expect(() =>
            submitFrame(
                lifecycle,
                makeFrame(),
                configuration
            )
        ).not.toThrow();
    });

    it("rejects rendering before initialization", () => {
        expect(() =>
            submitFrame(
                new GraphicsLifecycle(),
                makeFrame(),
                configuration
            )
        ).toThrow("Cannot render");
    });

    it("rejects rendering during initialization", () => {
        const lifecycle = new GraphicsLifecycle();

        lifecycle.initialize();

        expect(() =>
            submitFrame(
                lifecycle,
                makeFrame(),
                configuration
            )
        ).toThrow("Cannot render");
    });

    it("accepts the initial empty frame", () => {
        expect(() =>
            submitFrame(
                ready(),
                createEmptyRenderFrame(),
                configuration
            )
        ).not.toThrow();
    });
});

describe("Graphics integration: viewport", () => {
    it.each([
        { width: 1920, height: 1080, resolution: 1 },
        { width: 1366, height: 768, resolution: 1.5 },
        { width: 390, height: 844, resolution: 3 },
        { width: 844, height: 390, resolution: 3 },
        { width: 3840, height: 2160, resolution: 2 },
        { width: 3286, height: 1080, resolution: 1.5 }
    ])("normalizes viewport %j", (viewport) => {
        const normalized = resize(
            ready(),
            viewport,
            configuration
        );

        validateGraphicsViewport(normalized);

        expect(normalized.width).toBe(viewport.width);
        expect(normalized.height).toBe(viewport.height);

        expect(normalized.resolution).toBe(
            Math.min(viewport.resolution, 2)
        );
    });

    it("permits resizing while suspended", () => {
        const lifecycle = ready();

        lifecycle.suspend();

        const viewport = resize(
            lifecycle,
            {
                width: 800,
                height: 600,
                resolution: 1
            },
            configuration
        );

        expect(viewport.width).toBe(800);
        expect(lifecycle.state).toBe("suspended");
    });

    it("rejects resizing after destruction", () => {
        const lifecycle = ready();

        lifecycle.beginDestroy();
        lifecycle.completeDestroy();

        expect(() =>
            resize(
                lifecycle,
                {
                    width: 800,
                    height: 600,
                    resolution: 1
                },
                configuration
            )
        ).toThrow("Cannot resize");
    });

    it("preserves readiness after invalid resize", () => {
        const lifecycle = ready();

        expect(() =>
            resize(
                lifecycle,
                {
                    width: 0,
                    height: 600,
                    resolution: 1
                },
                configuration
            )
        ).toThrow();

        expect(lifecycle.state).toBe("ready");
    });
});

describe("Graphics integration: resource budgets", () => {
    it.each([0, 1, 12, 27, 32])(
        "accepts %i characters",
        (count) => {
            expect(() =>
                submitFrame(
                    ready(),
                    makeFrame(0, count, 0),
                    configuration
                )
            ).not.toThrow();
        }
    );

    it.each([0, 1, 64, 128, 256])(
        "accepts %i particles",
        (count) => {
            expect(() =>
                submitFrame(
                    ready(),
                    makeFrame(0, 0, count),
                    configuration
                )
            ).not.toThrow();
        }
    );

    it("accepts both maximum budgets simultaneously", () => {
        expect(() =>
            submitFrame(
                ready(),
                makeFrame(0, 32, 256),
                configuration
            )
        ).not.toThrow();
    });

    it("rejects excessive character population", () => {
        expect(() =>
            submitFrame(
                ready(),
                makeFrame(0, 33, 0),
                configuration
            )
        ).toThrow("Character budget exceeded");
    });

    it("rejects excessive particle population", () => {
        expect(() =>
            submitFrame(
                ready(),
                makeFrame(0, 0, 257),
                configuration
            )
        ).toThrow("Particle budget exceeded");
    });

    it("supports disabled character population", () => {
        const custom = createGraphicsConfiguration({
            maxCharacters: 0
        });

        expect(() =>
            submitFrame(
                ready(),
                makeFrame(0, 0, 128),
                custom
            )
        ).not.toThrow();
    });

    it("supports disabled particle population", () => {
        const custom = createGraphicsConfiguration({
            maxParticles: 0
        });

        expect(() =>
            submitFrame(
                ready(),
                makeFrame(0, 12, 0),
                custom
            )
        ).not.toThrow();
    });

    it("isolates independent resource budgets", () => {
        const small = createGraphicsConfiguration({
            maxCharacters: 1
        });

        const frame = makeFrame(0, 12, 0);

        expect(() =>
            submitFrame(ready(), frame, small)
        ).toThrow();

        expect(() =>
            submitFrame(
                ready(),
                frame,
                configuration
            )
        ).not.toThrow();
    });
});

describe("Graphics integration: visual data", () => {
    it("accepts characters entering from negative coordinates", () => {
        const frame = {
            ...makeFrame(),
            characters: [
                character(0, { x: -32, y: -10 })
            ]
        };

        expect(() =>
            submitFrame(
                ready(),
                frame,
                configuration
            )
        ).not.toThrow();
    });

    it("accepts characters leaving beyond the viewport", () => {
        const frame = {
            ...makeFrame(),
            characters: [
                character(0, { x: 4000, y: 2200 })
            ]
        };

        expect(() =>
            submitFrame(
                ready(),
                frame,
                configuration
            )
        ).not.toThrow();
    });

    it("rejects nonfinite visual coordinates", () => {
        const frame = {
            ...makeFrame(),
            characters: [
                character(0, { x: Infinity })
            ]
        };

        expect(() =>
            submitFrame(
                ready(),
                frame,
                configuration
            )
        ).toThrow();
    });

    it("rejects cross-category identity collisions", () => {
        const frame = {
            ...makeFrame(),
            particles: [
                particle(0, {
                    instanceId: "character-0"
                })
            ]
        };

        expect(() =>
            submitFrame(
                ready(),
                frame,
                configuration
            )
        ).toThrow("Duplicate instance");
    });

    it("accepts shared textures with independent instances", () => {
        expect(() =>
            submitFrame(
                ready(),
                makeFrame(0, 27, 128),
                configuration
            )
        ).not.toThrow();
    });

    it("preserves frame data after validation", () => {
        const frame = makeFrame(120, 12, 128);
        const before = JSON.stringify(frame);

        submitFrame(
            ready(),
            frame,
            configuration
        );

        expect(JSON.stringify(frame)).toBe(before);
    });

    it("preserves readiness after rejected frame", () => {
        const lifecycle = ready();

        expect(() =>
            submitFrame(
                lifecycle,
                makeFrame(0, 33, 0),
                configuration
            )
        ).toThrow();

        expect(lifecycle.state).toBe("ready");

        expect(() =>
            submitFrame(
                lifecycle,
                makeFrame(1, 12, 128),
                configuration
            )
        ).not.toThrow();
    });
});

describe("Graphics integration: lifecycle", () => {
    it("blocks frames during suspension", () => {
        const lifecycle = ready();

        lifecycle.suspend();

        expect(() =>
            submitFrame(
                lifecycle,
                makeFrame(),
                configuration
            )
        ).toThrow("Cannot render");
    });

    it("accepts frames after resumption", () => {
        const lifecycle = ready();

        lifecycle.suspend();
        lifecycle.resume();

        expect(() =>
            submitFrame(
                lifecycle,
                makeFrame(),
                configuration
            )
        ).not.toThrow();
    });

    it("blocks frames during destruction", () => {
        const lifecycle = ready();

        lifecycle.beginDestroy();

        expect(() =>
            submitFrame(
                lifecycle,
                makeFrame(),
                configuration
            )
        ).toThrow("Cannot render");
    });

    it("blocks frames after destruction", () => {
        const lifecycle = ready();

        lifecycle.beginDestroy();
        lifecycle.completeDestroy();

        expect(() =>
            submitFrame(
                lifecycle,
                makeFrame(),
                configuration
            )
        ).toThrow("Cannot render");
    });

    it("blocks frames after runtime failure", () => {
        const lifecycle = ready();

        lifecycle.fail(new Error("GPU unavailable"));

        expect(() =>
            submitFrame(
                lifecycle,
                makeFrame(),
                configuration
            )
        ).toThrow("Cannot render");
    });

    it("supports replacement after failed instance cleanup", () => {
        const previous = ready();

        previous.fail(new Error("Context lost"));
        previous.beginDestroy();
        previous.completeDestroy();

        const replacement = ready();

        expect(previous.isTerminal).toBe(true);

        expect(() =>
            submitFrame(
                replacement,
                makeFrame(),
                configuration
            )
        ).not.toThrow();
    });

    it("rejects late readiness after shutdown starts", () => {
        const lifecycle = new GraphicsLifecycle();

        lifecycle.initialize();
        lifecycle.beginDestroy();

        expect(() =>
            lifecycle.markReady()
        ).toThrow(GraphicsLifecycleError);
    });

    it("isolates suspended and active instances", () => {
        const first = ready();
        const second = ready();

        first.suspend();

        expect(() =>
            submitFrame(
                first,
                makeFrame(),
                configuration
            )
        ).toThrow();

        expect(() =>
            submitFrame(
                second,
                makeFrame(),
                configuration
            )
        ).not.toThrow();
    });
});

describe("Graphics integration: sustained validation", () => {
    it("validates 3600 sequential logical frames", () => {
        const lifecycle = ready();

        const population = makeFrame(0, 12, 128);

        for (let sequence = 0; sequence < 3600; sequence++) {
            submitFrame(
                lifecycle,
                {
                    ...population,
                    sequence,
                    elapsedSeconds: sequence / 60
                },
                configuration
            );
        }

        expect(lifecycle.state).toBe("ready");
    });

    it("validates 600 frames at maximum resource budgets", () => {
        const lifecycle = ready();

        const population = makeFrame(0, 32, 256);

        for (let sequence = 0; sequence < 600; sequence++) {
            submitFrame(
                lifecycle,
                {
                    ...population,
                    sequence,
                    elapsedSeconds: sequence / 60
                },
                configuration
            );
        }

        expect(lifecycle.canRender).toBe(true);
    });

    it("supports 1000 suspend and resume cycles", () => {
        const lifecycle = ready();
        const frame = makeFrame(0, 12, 128);

        for (let index = 0; index < 1000; index++) {
            lifecycle.suspend();

            resize(
                lifecycle,
                {
                    width: 1920,
                    height: 1080,
                    resolution: 1.5
                },
                configuration
            );

            lifecycle.resume();

            submitFrame(
                lifecycle,
                frame,
                configuration
            );
        }

        expect(lifecycle.state).toBe("ready");
    });

    it("supports 1000 independent logical renderer sessions", () => {
        for (let index = 0; index < 1000; index++) {
            const lifecycle = ready();

            submitFrame(
                lifecycle,
                makeFrame(index),
                configuration
            );

            lifecycle.beginDestroy();
            lifecycle.completeDestroy();

            expect(lifecycle.isTerminal).toBe(true);
        }
    });
});
