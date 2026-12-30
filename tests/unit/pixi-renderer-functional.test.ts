import {
    describe,
    expect,
    it,
    vi
} from "vitest";

import type { Application } from "pixi.js";

import {
    PixiGraphicsRenderer,
    createGraphicsConfiguration,
    createEmptyRenderFrame
} from "@patico/renderer";

import type {
    GraphicsConfiguration,
    PixiApplicationFactory,
    RenderCharacter,
    RenderParticle
} from "@patico/renderer";

const viewport = {
    width: 320,
    height: 180,
    resolution: 1
};

function fixture() {
    const init = vi.fn(async () => {});
    const destroy = vi.fn();
    const stop = vi.fn();
    const render = vi.fn();
    const resize = vi.fn();

    const canvas = {
        style: {
            background: "",
            imageRendering: "",
            pointerEvents: ""
        }
    };

    const getParameter = vi.fn<
        (parameter: number) => unknown
    >(parameter =>
        parameter === 3386
            ? new Int32Array([8192, 8192])
            : 8192
    );

    const getContextAttributes = vi.fn<
        () => { alpha: boolean } | null
    >(() => ({
        alpha: true
    }));

    const application = {
        init,
        destroy,
        render,
        canvas,

        ticker: {
            stop
        },

        renderer: {
            resize,

            gl: {
                MAX_TEXTURE_SIZE: 3379,
                MAX_RENDERBUFFER_SIZE: 34024,
                MAX_VIEWPORT_DIMS: 3386,
                getParameter,
                getContextAttributes
            }
        }
    } as unknown as Application;

    const factory = {
        create: vi.fn(async () => application),
        isWebGL: vi.fn(() => true)
    } satisfies PixiApplicationFactory;

    const renderer = new PixiGraphicsRenderer(factory);

    return {
        renderer,
        application,
        factory,
        canvas,
        init,
        destroy,
        stop,
        render,
        resize,
        getParameter,
        getContextAttributes
    };
}

async function ready(
    f: ReturnType<typeof fixture>,
    configuration: GraphicsConfiguration =
        createGraphicsConfiguration()
): Promise<void> {
    await f.renderer.initialize(
        viewport,
        configuration
    );
}

const character: RenderCharacter = {
    instanceId: "character-1",
    definitionId: "duck-yellow",
    textureId: "duck-idle",
    frameIndex: 0,
    x: 10,
    y: 20,
    width: 32,
    height: 32,
    facing: 1,
    opacity: 1,
    visible: true,
    layer: 0
};

const particle: RenderParticle = {
    instanceId: "particle-1",
    textureId: "leaf",
    x: 10,
    y: 20,
    width: 8,
    height: 8,
    rotation: 0,
    opacity: 1,
    visible: true,
    layer: 1
};

describe("Pixi renderer capabilities", () => {
    it("exposes empty initial resources", () => {
        const f = fixture();

        expect(f.renderer.state).toBe("created");
        expect(f.renderer.canvas).toBeNull();
        expect(f.renderer.capabilities).toBeNull();
        expect(f.renderer.viewport).toBeNull();
        expect(f.renderer.failure).toBeNull();
    });

    it("reports verified WebGL capabilities", async () => {
        const f = fixture();

        await ready(f);

        expect(f.renderer.capabilities).toEqual({
            backend: "webgl",
            hardwareAccelerated: false,
            transparency: true,
            maxTextureSize: 8192
        });

        expect(f.renderer.canvas).toBe(f.canvas);
        expect(f.renderer.viewport).toEqual(viewport);

        await f.renderer.destroy();
    });

    it("does not claim transparency without alpha", async () => {
        const f = fixture();

        f.getContextAttributes.mockReturnValue({
            alpha: false
        });

        await ready(f);

        expect(
            f.renderer.capabilities?.transparency
        ).toBe(false);

        await f.renderer.destroy();
    });

    it("handles unavailable context attributes", async () => {
        const f = fixture();

        f.getContextAttributes.mockReturnValue(null);

        await ready(f);

        expect(
            f.renderer.capabilities?.transparency
        ).toBe(false);

        await f.renderer.destroy();
    });

    it("configures pixelated transparent canvas", async () => {
        const f = fixture();

        await ready(f);

        expect(f.canvas.style).toEqual({
            background: "transparent",
            imageRendering: "pixelated",
            pointerEvents: "none"
        });

        await f.renderer.destroy();
    });

    it("supports linear canvas presentation", async () => {
        const f = fixture();

        await ready(
            f,
            createGraphicsConfiguration({
                textureSampling: "linear"
            })
        );

        expect(
            f.canvas.style.imageRendering
        ).toBe("auto");

        await f.renderer.destroy();
    });

    it("exposes immutable capabilities and viewport", async () => {
        const f = fixture();

        await ready(f);

        expect(
            Object.isFrozen(f.renderer.capabilities)
        ).toBe(true);

        expect(
            Object.isFrozen(f.renderer.viewport)
        ).toBe(true);

        await f.renderer.destroy();
    });

    it("retains an independent configuration snapshot", async () => {
        const f = fixture();

        const settings = {
            ...createGraphicsConfiguration()
        };

        await ready(f, settings);

        settings.maxResolution = 4;

        f.renderer.resize({
            width: 640,
            height: 360,
            resolution: 4
        });

        expect(
            f.renderer.viewport?.resolution
        ).toBe(2);

        await f.renderer.destroy();
    });

    it.each([
        0,
        -1,
        1.5,
        NaN,
        Infinity
    ])("rejects invalid texture limit %s", async limit => {
        const f = fixture();

        f.getParameter.mockReturnValue(limit);

        await expect(
            ready(f)
        ).rejects.toThrow("Invalid WebGL limit: MAX_TEXTURE_SIZE");

        expect(f.renderer.state).toBe("failed");
        expect(f.renderer.canvas).toBeNull();
        expect(f.destroy).toHaveBeenCalledTimes(1);

        await f.renderer.destroy();
    });
});

describe("Pixi renderer state operations", () => {
    it("suspends a ready renderer", async () => {
        const f = fixture();

        await ready(f);

        f.renderer.suspend();

        expect(f.renderer.state).toBe("suspended");

        await f.renderer.destroy();
    });

    it("resumes a suspended renderer", async () => {
        const f = fixture();

        await ready(f);

        f.renderer.suspend();
        f.renderer.resume();

        expect(f.renderer.state).toBe("ready");

        f.renderer.render(createEmptyRenderFrame());

        expect(f.render).toHaveBeenCalledTimes(1);

        await f.renderer.destroy();
    });

    it("supports repeated suspension", async () => {
        const f = fixture();

        await ready(f);

        f.renderer.suspend();
        f.renderer.suspend();

        expect(f.renderer.state).toBe("suspended");

        await f.renderer.destroy();
    });

    it("supports repeated resumption", async () => {
        const f = fixture();

        await ready(f);

        f.renderer.resume();
        f.renderer.resume();

        expect(f.renderer.state).toBe("ready");

        await f.renderer.destroy();
    });

    it("rejects rendering while suspended", async () => {
        const f = fixture();

        await ready(f);

        f.renderer.suspend();

        expect(() => {
            f.renderer.render(createEmptyRenderFrame());
        }).toThrow();

        expect(f.render).not.toHaveBeenCalled();

        await f.renderer.destroy();
    });

    it("rejects suspension before initialization", () => {
        const f = fixture();

        expect(() => {
            f.renderer.suspend();
        }).toThrow();

        expect(f.renderer.state).toBe("created");
    });

    it("rejects resumption before initialization", () => {
        const f = fixture();

        expect(() => {
            f.renderer.resume();
        }).toThrow();

        expect(f.renderer.state).toBe("created");
    });
});

describe("Pixi renderer resizing", () => {
    it("resizes a ready renderer", async () => {
        const f = fixture();

        await ready(f);

        const next = {
            width: 800,
            height: 600,
            resolution: 1.5
        };

        f.renderer.resize(next);

        expect(f.resize).toHaveBeenCalledWith(
            800,
            600,
            1.5
        );

        expect(f.renderer.viewport).toEqual(next);
        expect(f.renderer.viewport).not.toBe(next);

        await f.renderer.destroy();
    });

    it("normalizes excessive resolution", async () => {
        const f = fixture();

        await ready(f);

        f.renderer.resize({
            width: 800,
            height: 600,
            resolution: 8
        });

        expect(f.resize).toHaveBeenCalledWith(
            800,
            600,
            2
        );

        await f.renderer.destroy();
    });

    it("resizes while suspended", async () => {
        const f = fixture();

        await ready(f);

        f.renderer.suspend();

        f.renderer.resize({
            width: 640,
            height: 360,
            resolution: 2
        });

        expect(f.renderer.state).toBe("suspended");

        expect(f.resize).toHaveBeenCalledWith(
            640,
            360,
            2
        );

        await f.renderer.destroy();
    });

    it("rejects invalid dimensions without changing state", async () => {
        const f = fixture();

        await ready(f);

        expect(() => {
            f.renderer.resize({
                width: 0,
                height: 180,
                resolution: 1
            });
        }).toThrow();

        expect(f.renderer.state).toBe("ready");
        expect(f.renderer.viewport).toEqual(viewport);
        expect(f.resize).toHaveBeenCalledTimes(1);
        expect(f.resize).toHaveBeenNthCalledWith(
            1, 320, 180, 1
        );

        await f.renderer.destroy();
    });

    it("records a backend resize failure", async () => {
        const f = fixture();

        await ready(f);

        const error = new Error("Resize failed");

        f.resize.mockImplementationOnce(() => {
            throw error;
        });

        expect(() => {
            f.renderer.resize({
                width: 800,
                height: 600,
                resolution: 1
            });
        }).toThrow(error);

        expect(f.renderer.state).toBe("failed");
        expect(f.renderer.failure).toBe(error);
        expect(f.renderer.viewport).toEqual(viewport);

        await f.renderer.destroy();
    });
});

describe("Pixi renderer frame processing", () => {
    it("renders an empty logical frame manually", async () => {
        const f = fixture();

        await ready(f);

        f.renderer.render(createEmptyRenderFrame());

        expect(f.render).toHaveBeenCalledTimes(1);
        expect(f.stop).toHaveBeenCalledTimes(1);

        await f.renderer.destroy();
    });

    it("rejects an invalid logical frame", async () => {
        const f = fixture();

        await ready(f);

        expect(() => {
            f.renderer.render({
                ...createEmptyRenderFrame(),
                sequence: -1
            });
        }).toThrow();

        expect(f.render).not.toHaveBeenCalled();
        expect(f.renderer.state).toBe("ready");

        await f.renderer.destroy();
    });

    it("rejects characters before entity implementation", async () => {
        const f = fixture();

        await ready(f);

        expect(() => {
            f.renderer.render({
                ...createEmptyRenderFrame(),
                characters: [character]
            });
        }).toThrow("Entity rendering is not implemented");

        expect(f.render).not.toHaveBeenCalled();

        await f.renderer.destroy();
    });

    it("rejects particles before entity implementation", async () => {
        const f = fixture();

        await ready(f);

        expect(() => {
            f.renderer.render({
                ...createEmptyRenderFrame(),
                particles: [particle]
            });
        }).toThrow("Entity rendering is not implemented");

        expect(f.render).not.toHaveBeenCalled();

        await f.renderer.destroy();
    });

    it("records a backend rendering failure", async () => {
        const f = fixture();

        await ready(f);

        const error = new Error("Render failed");

        f.render.mockImplementationOnce(() => {
            throw error;
        });

        expect(() => {
            f.renderer.render(createEmptyRenderFrame());
        }).toThrow(error);

        expect(f.renderer.state).toBe("failed");
        expect(f.renderer.failure).toBe(error);

        await f.renderer.destroy();
    });
});

describe("Pixi renderer initialization failures", () => {
    it("preserves created state for invalid viewport", async () => {
        const f = fixture();

        await expect(
            f.renderer.initialize(
                {
                    width: 0,
                    height: 180,
                    resolution: 1
                },
                createGraphicsConfiguration()
            )
        ).rejects.toThrow();

        expect(f.renderer.state).toBe("created");
        expect(f.factory.create).not.toHaveBeenCalled();

        await f.renderer.destroy();
    });

    it("preserves backend capability query failure", async () => {
        const f = fixture();

        const error = new Error("Capability query failed");

        f.getParameter.mockImplementationOnce(() => {
            throw error;
        });

        await expect(ready(f)).rejects.toBe(error);

        expect(f.renderer.state).toBe("failed");
        expect(f.renderer.failure).toBe(error);
        expect(f.destroy).toHaveBeenCalledTimes(1);

        await f.renderer.destroy();
    });

    it("preserves initialization and cleanup errors", async () => {
        const f = fixture();

        const initializationError =
            new Error("Capability query failed");

        const cleanupError =
            new Error("Cleanup failed");

        f.getParameter.mockImplementationOnce(() => {
            throw initializationError;
        });

        f.destroy.mockImplementationOnce(() => {
            throw cleanupError;
        });

        const failure = await ready(f).then(
            () => {
                throw new Error(
                    "Initialization unexpectedly succeeded"
                );
            },
            error => error
        );

        expect(failure).toBeInstanceOf(AggregateError);

        expect(failure.errors).toEqual([
            initializationError,
            cleanupError
        ]);

        expect(f.renderer.failure).toBe(failure);
        expect(f.renderer.state).toBe("failed");
        expect(f.renderer.canvas).toBeNull();
        expect(f.destroy).toHaveBeenCalledTimes(1);

        await f.renderer.destroy();

        expect(f.destroy).toHaveBeenCalledTimes(1);
    });
});

describe("Pixi device-specific initialization budget", () => {
    const requested = Object.freeze({
        width: 800,
        height: 600,
        resolution: 2
    });

    function setDeviceLimits(
        f: ReturnType<typeof fixture>,
        texture: number,
        renderbuffer: number,
        viewportWidth: number,
        viewportHeight: number
    ): void {
        f.getParameter.mockImplementation(parameter => {
            switch (parameter) {
                case 3379:
                    return texture;

                case 34024:
                    return renderbuffer;

                case 3386:
                    return new Int32Array([
                        viewportWidth,
                        viewportHeight
                    ]);

                default:
                    throw new Error(
                        `Unexpected WebGL query: ${parameter}`
                    );
            }
        });
    }

    it.each([
        {
            name: "unrestricted",
            texture: 8192,
            renderbuffer: 8192,
            width: 8192,
            height: 8192,
            expectedResolution: 2
        },
        {
            name: "texture restricted",
            texture: 1024,
            renderbuffer: 8192,
            width: 8192,
            height: 8192,
            expectedResolution: 1.28
        },
        {
            name: "renderbuffer restricted",
            texture: 8192,
            renderbuffer: 1200,
            width: 8192,
            height: 8192,
            expectedResolution: 1.5
        },
        {
            name: "viewport width restricted",
            texture: 8192,
            renderbuffer: 8192,
            width: 1000,
            height: 8192,
            expectedResolution: 1.25
        },
        {
            name: "viewport height restricted",
            texture: 8192,
            renderbuffer: 8192,
            width: 8192,
            height: 900,
            expectedResolution: 1.5
        },
        {
            name: "minimum resolution boundary",
            texture: 8192,
            renderbuffer: 8192,
            width: 800,
            height: 600,
            expectedResolution: 1
        }
    ])(
        "initializes safely on $name",
        async device => {
            const f = fixture();

            setDeviceLimits(
                f,
                device.texture,
                device.renderbuffer,
                device.width,
                device.height
            );

            await f.renderer.initialize(
                requested,
                createGraphicsConfiguration()
            );

            try {
                expect(f.renderer.state).toBe("ready");

                expect(f.init).toHaveBeenCalledOnce();

                expect(f.init).toHaveBeenCalledWith(
                    expect.objectContaining({
                        width: 64,
                        height: 64,
                        resolution: 1
                    })
                );

                expect(
                    f.getParameter
                ).toHaveBeenCalledTimes(3);

                expect(f.getParameter)
                    .toHaveBeenNthCalledWith(1, 3379);

                expect(f.getParameter)
                    .toHaveBeenNthCalledWith(2, 34024);

                expect(f.getParameter)
                    .toHaveBeenNthCalledWith(3, 3386);

                expect(
                    f.init.mock.invocationCallOrder[0]!
                ).toBeLessThan(
                    f.getParameter.mock.invocationCallOrder[0]!
                );

                expect(
                    f.getParameter.mock.invocationCallOrder[2]!
                ).toBeLessThan(
                    f.resize.mock.invocationCallOrder[0]!
                );

                const effective = f.renderer.viewport!;

                expect(effective.width).toBe(800);
                expect(effective.height).toBe(600);

                expect(effective.resolution).toBeCloseTo(
                    device.expectedResolution,
                    10
                );

                const physicalWidth = Math.ceil(
                    effective.width * effective.resolution
                );

                const physicalHeight = Math.ceil(
                    effective.height * effective.resolution
                );

                const maximumWidth = Math.min(
                    8192,
                    device.texture,
                    device.renderbuffer,
                    device.width
                );

                const maximumHeight = Math.min(
                    8192,
                    device.texture,
                    device.renderbuffer,
                    device.height
                );

                expect(physicalWidth)
                    .toBeLessThanOrEqual(maximumWidth);

                expect(physicalHeight)
                    .toBeLessThanOrEqual(maximumHeight);

                expect(physicalWidth * physicalHeight)
                    .toBeLessThanOrEqual(
                        Math.min(
                            8388608,
                            maximumWidth * maximumHeight
                        )
                    );

                expect(f.resize).toHaveBeenCalledOnce();

                expect(f.resize).toHaveBeenCalledWith(
                    800,
                    600,
                    effective.resolution
                );

                expect(
                    f.renderer.capabilities?.maxTextureSize
                ).toBe(device.texture);

                expect(Object.isFrozen(effective)).toBe(true);

                expect(requested.resolution).toBe(2);

                expect(f.destroy).not.toHaveBeenCalled();
            } finally {
                await f.renderer.destroy();
            }

            expect(f.destroy).toHaveBeenCalledOnce();
        }
    );

    it.each([
        {
            name: "texture limit",
            texture: 799,
            renderbuffer: 8192,
            width: 8192,
            height: 8192
        },
        {
            name: "renderbuffer limit",
            texture: 8192,
            renderbuffer: 799,
            width: 8192,
            height: 8192
        },
        {
            name: "viewport width",
            texture: 8192,
            renderbuffer: 8192,
            width: 799,
            height: 8192
        },
        {
            name: "viewport height",
            texture: 8192,
            renderbuffer: 8192,
            width: 8192,
            height: 599
        }
    ])(
        "rejects a surface exceeding minimum $name",
        async device => {
            const f = fixture();

            setDeviceLimits(
                f,
                device.texture,
                device.renderbuffer,
                device.width,
                device.height
            );

            await expect(
                f.renderer.initialize(
                    requested,
                    createGraphicsConfiguration()
                )
            ).rejects.toThrow(
                "Graphics surface exceeds minimum resolution budget"
            );

            expect(f.renderer.state).toBe("failed");

            expect(f.renderer.failure)
                .toBeInstanceOf(RangeError);

            expect(f.renderer.viewport).toBeNull();
            expect(f.renderer.canvas).toBeNull();
            expect(f.renderer.capabilities).toBeNull();

            expect(f.init).toHaveBeenCalledOnce();
            expect(f.resize).not.toHaveBeenCalled();
            expect(f.destroy).toHaveBeenCalledOnce();

            await f.renderer.destroy();

            expect(f.destroy).toHaveBeenCalledOnce();
        }
    );

    it.each([
        {
            name: "zero renderbuffer limit",
            parameter: 34024,
            value: 0,
            message: "MAX_RENDERBUFFER_SIZE"
        },
        {
            name: "fractional renderbuffer limit",
            parameter: 34024,
            value: 1024.5,
            message: "MAX_RENDERBUFFER_SIZE"
        },
        {
            name: "untyped viewport dimensions",
            parameter: 3386,
            value: [8192, 8192],
            message: "MAX_VIEWPORT_DIMS"
        },
        {
            name: "invalid viewport dimensions length",
            parameter: 3386,
            value: new Int32Array([8192]),
            message: "MAX_VIEWPORT_DIMS"
        },
        {
            name: "zero viewport width",
            parameter: 3386,
            value: new Int32Array([0, 8192]),
            message: "MAX_VIEWPORT_DIMS width"
        },
        {
            name: "negative viewport height",
            parameter: 3386,
            value: new Int32Array([8192, -1]),
            message: "MAX_VIEWPORT_DIMS height"
        }
    ])(
        "rejects $name before final surface allocation",
        async invalid => {
            const f = fixture();

            f.getParameter.mockImplementation(parameter => {
                if (parameter === invalid.parameter) {
                    return invalid.value;
                }

                return parameter === 3386
                    ? new Int32Array([8192, 8192])
                    : 8192;
            });

            await expect(
                f.renderer.initialize(
                    requested,
                    createGraphicsConfiguration()
                )
            ).rejects.toThrow(
                `Invalid WebGL limit: ${invalid.message}`
            );

            expect(f.renderer.state).toBe("failed");
            expect(f.renderer.failure)
                .toBeInstanceOf(RangeError);

            expect(f.renderer.viewport).toBeNull();
            expect(f.renderer.canvas).toBeNull();
            expect(f.renderer.capabilities).toBeNull();

            expect(f.resize).not.toHaveBeenCalled();
            expect(f.destroy).toHaveBeenCalledOnce();

            await f.renderer.destroy();

            expect(f.destroy).toHaveBeenCalledOnce();
        }
    );

    it("preserves the global pixel budget on capable devices", async () => {
        const f = fixture();

        setDeviceLimits(
            f,
            16384,
            16384,
            16384,
            16384
        );

        await f.renderer.initialize(
            {
                width: 3840,
                height: 2160,
                resolution: 2
            },
            createGraphicsConfiguration()
        );

        try {
            const effective = f.renderer.viewport!;

            expect(effective.width).toBe(3840);
            expect(effective.height).toBe(2160);

            expect(effective.resolution).toBeGreaterThan(1);
            expect(effective.resolution).toBeLessThan(2);

            const physicalWidth = Math.ceil(
                effective.width * effective.resolution
            );

            const physicalHeight = Math.ceil(
                effective.height * effective.resolution
            );

            expect(physicalWidth * physicalHeight)
                .toBeLessThanOrEqual(8388608);

            expect(f.resize).toHaveBeenCalledOnce();

            expect(f.resize).toHaveBeenCalledWith(
                3840,
                2160,
                effective.resolution
            );

            expect(
                f.renderer.capabilities?.maxTextureSize
            ).toBe(16384);
        } finally {
            await f.renderer.destroy();
        }
    });

    it("isolates device budgets during concurrent initialization", async () => {
        const restricted = fixture();
        const capable = fixture();

        setDeviceLimits(
            restricted,
            1024,
            8192,
            8192,
            8192
        );

        setDeviceLimits(
            capable,
            8192,
            8192,
            8192,
            8192
        );

        await Promise.all([
            restricted.renderer.initialize(
                requested,
                createGraphicsConfiguration()
            ),
            capable.renderer.initialize(
                requested,
                createGraphicsConfiguration()
            )
        ]);

        try {
            const first = restricted.renderer.viewport!;
            const second = capable.renderer.viewport!;

            expect(first.resolution).toBeCloseTo(1.28, 10);
            expect(second.resolution).toBe(2);

            expect(first).not.toBe(second);

            expect(
                restricted.renderer.capabilities?.maxTextureSize
            ).toBe(1024);

            expect(
                capable.renderer.capabilities?.maxTextureSize
            ).toBe(8192);

            expect(restricted.resize).toHaveBeenCalledOnce();
            expect(capable.resize).toHaveBeenCalledOnce();

            await restricted.renderer.destroy();

            expect(restricted.renderer.state).toBe("destroyed");
            expect(capable.renderer.state).toBe("ready");
            expect(capable.renderer.viewport).toBe(second);
            expect(capable.destroy).not.toHaveBeenCalled();

            capable.renderer.render(createEmptyRenderFrame());

            expect(capable.render).toHaveBeenCalledOnce();
        } finally {
            await Promise.all([
                restricted.renderer.destroy(),
                capable.renderer.destroy()
            ]);
        }

        expect(restricted.destroy).toHaveBeenCalledOnce();
        expect(capable.destroy).toHaveBeenCalledOnce();
    });
});

describe("Pixi device-aware runtime resizing", () => {
    function restrict(
        f: ReturnType<typeof fixture>,
        limit: number
    ): void {
        f.getParameter.mockImplementation(parameter =>
            parameter === 3386
                ? new Int32Array([limit, limit])
                : limit
        );
    }

    it("adapts runtime DPR to the persisted device budget", async () => {
        const f = fixture();

        restrict(f, 1024);

        await ready(f);

        try {
            const requested = Object.freeze({
                width: 800,
                height: 600,
                resolution: 2
            });

            f.renderer.resize(requested);

            const effective = f.renderer.viewport!;

            expect(effective.width).toBe(800);
            expect(effective.height).toBe(600);
            expect(effective.resolution).toBeCloseTo(1.28, 10);

            expect(
                Math.ceil(effective.width * effective.resolution)
            ).toBeLessThanOrEqual(1024);

            expect(
                Math.ceil(effective.height * effective.resolution)
            ).toBeLessThanOrEqual(1024);

            expect(f.resize).toHaveBeenCalledTimes(2);

            expect(f.resize).toHaveBeenLastCalledWith(
                800,
                600,
                effective.resolution
            );

            expect(f.renderer.state).toBe("ready");
            expect(Object.isFrozen(effective)).toBe(true);
            expect(effective).not.toBe(requested);
            expect(requested.resolution).toBe(2);

            expect(f.getParameter).toHaveBeenCalledTimes(3);
        } finally {
            await f.renderer.destroy();
        }
    });

    it("rejects an infeasible resize without losing resources", async () => {
        const f = fixture();

        restrict(f, 1024);

        await ready(f);

        try {
            const previous = f.renderer.viewport;
            const canvas = f.renderer.canvas;
            const capabilities = f.renderer.capabilities;

            expect(() => {
                f.renderer.resize({
                    width: 1025,
                    height: 600,
                    resolution: 2
                });
            }).toThrow(
                "Graphics surface exceeds minimum resolution budget"
            );

            expect(f.renderer.state).toBe("ready");
            expect(f.renderer.failure).toBeNull();
            expect(f.renderer.viewport).toBe(previous);
            expect(f.renderer.canvas).toBe(canvas);
            expect(f.renderer.capabilities).toBe(capabilities);

            expect(f.resize).toHaveBeenCalledOnce();
            expect(f.destroy).not.toHaveBeenCalled();

            f.renderer.render(createEmptyRenderFrame());

            expect(f.render).toHaveBeenCalledOnce();

            f.renderer.resize({
                width: 640,
                height: 360,
                resolution: 1
            });

            expect(f.resize).toHaveBeenCalledTimes(2);

            expect(f.renderer.viewport).toEqual({
                width: 640,
                height: 360,
                resolution: 1
            });
        } finally {
            await f.renderer.destroy();
        }
    });

    it("preserves suspension during protected resizing", async () => {
        const f = fixture();

        restrict(f, 1024);

        await ready(f);

        try {
            f.renderer.suspend();

            f.renderer.resize({
                width: 800,
                height: 600,
                resolution: 2
            });

            const previous = f.renderer.viewport!;

            expect(previous.resolution).toBeCloseTo(1.28, 10);
            expect(f.renderer.state).toBe("suspended");

            expect(() => {
                f.renderer.resize({
                    width: 1025,
                    height: 600,
                    resolution: 1
                });
            }).toThrow(RangeError);

            expect(f.renderer.viewport).toBe(previous);
            expect(f.renderer.state).toBe("suspended");
            expect(f.renderer.failure).toBeNull();
            expect(f.resize).toHaveBeenCalledTimes(2);

            f.renderer.resume();

            expect(f.renderer.state).toBe("ready");

            f.renderer.render(createEmptyRenderFrame());

            expect(f.render).toHaveBeenCalledOnce();
        } finally {
            await f.renderer.destroy();
        }
    });

    it("preserves the global pixel budget during runtime resize", async () => {
        const f = fixture();

        restrict(f, 16384);

        await ready(f);

        try {
            f.renderer.resize({
                width: 3840,
                height: 2160,
                resolution: 2
            });

            const effective = f.renderer.viewport!;

            expect(effective.width).toBe(3840);
            expect(effective.height).toBe(2160);
            expect(effective.resolution).toBeGreaterThan(1);
            expect(effective.resolution).toBeLessThan(2);

            const pixels =
                Math.ceil(effective.width * effective.resolution) *
                Math.ceil(effective.height * effective.resolution);

            expect(pixels).toBeLessThanOrEqual(8388608);

            expect(f.resize).toHaveBeenLastCalledWith(
                3840,
                2160,
                effective.resolution
            );

            const previous = f.renderer.viewport;

            expect(() => {
                f.renderer.resize({
                    width: 7680,
                    height: 4320,
                    resolution: 1
                });
            }).toThrow(RangeError);

            expect(f.renderer.viewport).toBe(previous);
            expect(f.renderer.state).toBe("ready");
            expect(f.resize).toHaveBeenCalledTimes(2);
        } finally {
            await f.renderer.destroy();
        }
    });

    it("isolates persisted budgets across renderer instances", async () => {
        const restricted = fixture();
        const capable = fixture();

        restrict(restricted, 1024);
        restrict(capable, 8192);

        await Promise.all([
            ready(restricted),
            ready(capable)
        ]);

        try {
            const requested = {
                width: 800,
                height: 600,
                resolution: 2
            };

            restricted.renderer.resize(requested);
            capable.renderer.resize(requested);

            expect(
                restricted.renderer.viewport?.resolution
            ).toBeCloseTo(1.28, 10);

            expect(
                capable.renderer.viewport?.resolution
            ).toBe(2);

            const first = restricted.renderer.viewport;

            const larger = {
                width: 1600,
                height: 900,
                resolution: 2
            };

            expect(() => {
                restricted.renderer.resize(larger);
            }).toThrow(RangeError);

            capable.renderer.resize(larger);

            expect(restricted.renderer.viewport).toBe(first);
            expect(capable.renderer.viewport).toEqual(larger);

            expect(restricted.renderer.state).toBe("ready");
            expect(capable.renderer.state).toBe("ready");

            expect(restricted.resize).toHaveBeenCalledTimes(2);
            expect(capable.resize).toHaveBeenCalledTimes(3);

            expect(
                restricted.getParameter
            ).toHaveBeenCalledTimes(3);

            expect(
                capable.getParameter
            ).toHaveBeenCalledTimes(3);
        } finally {
            await Promise.all([
                restricted.renderer.destroy(),
                capable.renderer.destroy()
            ]);
        }
    });

    it("preserves the previous viewport on adapted backend failure", async () => {
        const f = fixture();

        restrict(f, 1024);

        await ready(f);

        try {
            const previous = f.renderer.viewport;
            const error = new Error("Protected resize failed");

            f.resize.mockImplementationOnce(() => {
                throw error;
            });

            expect(() => {
                f.renderer.resize({
                    width: 800,
                    height: 600,
                    resolution: 2
                });
            }).toThrow(error);

            expect(f.renderer.state).toBe("failed");
            expect(f.renderer.failure).toBe(error);
            expect(f.renderer.viewport).toBe(previous);

            expect(f.resize).toHaveBeenCalledTimes(2);
            expect(f.destroy).not.toHaveBeenCalled();
        } finally {
            await f.renderer.destroy();
        }

        expect(f.destroy).toHaveBeenCalledOnce();
    });
});

describe("Pixi runtime resize boundary conditions", () => {
    function restrict(
        f: ReturnType<typeof fixture>,
        limit: number
    ): void {
        f.getParameter.mockImplementation(parameter =>
            parameter === 3386
                ? new Int32Array([limit, limit])
                : limit
        );
    }

    async function withRestrictedRenderer(
        execute: (f: ReturnType<typeof fixture>) => void
    ): Promise<void> {
        const f = fixture();

        restrict(f, 1024);

        await ready(f);

        try {
            execute(f);
        } finally {
            await f.renderer.destroy();
        }
    }

    it("accepts the exact physical boundary", async () => {
        await withRestrictedRenderer(f => {
            f.renderer.resize({
                width: 1024,
                height: 1024,
                resolution: 2
            });

            expect(f.renderer.viewport).toEqual({
                width: 1024,
                height: 1024,
                resolution: 1
            });

            expect(f.resize).toHaveBeenLastCalledWith(
                1024, 1024, 1
            );

            expect(f.renderer.state).toBe("ready");
        });
    });

    it("rejects one pixel beyond the horizontal boundary", async () => {
        await withRestrictedRenderer(f => {
            const previous = f.renderer.viewport;

            expect(() => {
                f.renderer.resize({
                    width: 1025,
                    height: 1024,
                    resolution: 1
                });
            }).toThrow(RangeError);

            expect(f.renderer.viewport).toBe(previous);
            expect(f.renderer.state).toBe("ready");
            expect(f.renderer.failure).toBeNull();
            expect(f.resize).toHaveBeenCalledOnce();
        });
    });

    it("rejects one pixel beyond the vertical boundary", async () => {
        await withRestrictedRenderer(f => {
            const previous = f.renderer.viewport;

            expect(() => {
                f.renderer.resize({
                    width: 1024,
                    height: 1025,
                    resolution: 1
                });
            }).toThrow(RangeError);

            expect(f.renderer.viewport).toBe(previous);
            expect(f.renderer.state).toBe("ready");
            expect(f.renderer.failure).toBeNull();
            expect(f.resize).toHaveBeenCalledOnce();
        });
    });

    it("restores requested DPR when a smaller surface fits", async () => {
        await withRestrictedRenderer(f => {
            f.renderer.resize({
                width: 800,
                height: 600,
                resolution: 2
            });

            expect(
                f.renderer.viewport?.resolution
            ).toBeCloseTo(1.28, 10);

            f.renderer.resize({
                width: 512,
                height: 384,
                resolution: 2
            });

            expect(f.renderer.viewport).toEqual({
                width: 512,
                height: 384,
                resolution: 2
            });

            expect(f.resize).toHaveBeenLastCalledWith(
                512, 384, 2
            );

            expect(f.resize).toHaveBeenCalledTimes(3);
        });
    });

    it("maintains the physical budget across 256 consecutive resizes", async () => {
        await withRestrictedRenderer(f => {
            for (let index = 0; index < 256; index++) {
                const width = 320 + ((index * 17) % 705);
                const height = 180 + ((index * 23) % 845);

                f.renderer.resize({
                    width,
                    height,
                    resolution: 2
                });

                const effective = f.renderer.viewport!;

                const physicalWidth = Math.ceil(
                    effective.width * effective.resolution
                );

                const physicalHeight = Math.ceil(
                    effective.height * effective.resolution
                );

                expect(effective.width).toBe(width);
                expect(effective.height).toBe(height);

                expect(effective.resolution)
                    .toBeGreaterThanOrEqual(1);

                expect(effective.resolution)
                    .toBeLessThanOrEqual(2);

                expect(physicalWidth)
                    .toBeLessThanOrEqual(1024);

                expect(physicalHeight)
                    .toBeLessThanOrEqual(1024);

                expect(physicalWidth * physicalHeight)
                    .toBeLessThanOrEqual(1048576);

                expect(f.renderer.state).toBe("ready");

                expect(f.resize).toHaveBeenLastCalledWith(
                    width,
                    height,
                    effective.resolution
                );
            }

            expect(f.resize).toHaveBeenCalledTimes(257);

            expect(f.getParameter)
                .toHaveBeenCalledTimes(3);
        });
    });

    it("preserves the budget through 64 orientation changes", async () => {
        await withRestrictedRenderer(f => {
            for (let index = 0; index < 64; index++) {
                const landscape = index % 2 === 0;

                const width = landscape ? 960 : 540;
                const height = landscape ? 540 : 960;

                f.renderer.resize({
                    width,
                    height,
                    resolution: 2
                });

                const effective = f.renderer.viewport!;

                expect(effective.width).toBe(width);
                expect(effective.height).toBe(height);

                expect(effective.resolution)
                    .toBeCloseTo(1024 / 960, 10);

                expect(
                    Math.ceil(width * effective.resolution)
                ).toBeLessThanOrEqual(1024);

                expect(
                    Math.ceil(height * effective.resolution)
                ).toBeLessThanOrEqual(1024);

                expect(f.renderer.state).toBe("ready");
            }

            expect(f.resize).toHaveBeenCalledTimes(65);

            expect(f.getParameter)
                .toHaveBeenCalledTimes(3);
        });
    });

    it("retains the original budget without querying changed device limits", async () => {
        await withRestrictedRenderer(f => {
            restrict(f, 8192);

            f.renderer.resize({
                width: 800,
                height: 600,
                resolution: 2
            });

            expect(f.renderer.viewport?.resolution)
                .toBeCloseTo(1.28, 10);

            restrict(f, 512);

            f.renderer.resize({
                width: 800,
                height: 600,
                resolution: 2
            });

            expect(f.renderer.viewport?.resolution)
                .toBeCloseTo(1.28, 10);

            expect(f.getParameter)
                .toHaveBeenCalledTimes(3);

            expect(f.renderer.state).toBe("ready");
        });
    });

    it("publishes independent immutable viewport snapshots", async () => {
        await withRestrictedRenderer(f => {
            const requested = {
                width: 800,
                height: 600,
                resolution: 2
            };

            f.renderer.resize(requested);

            const first = f.renderer.viewport!;

            requested.width = 640;
            requested.height = 360;
            requested.resolution = 1;

            expect(first.width).toBe(800);
            expect(first.height).toBe(600);
            expect(first.resolution).toBeCloseTo(1.28, 10);

            f.renderer.resize(requested);

            const second = f.renderer.viewport!;

            expect(second).not.toBe(first);
            expect(second).not.toBe(requested);

            expect(Object.isFrozen(first)).toBe(true);
            expect(Object.isFrozen(second)).toBe(true);

            expect(second).toEqual({
                width: 640,
                height: 360,
                resolution: 1
            });

            expect(first.width).toBe(800);
            expect(first.height).toBe(600);
        });
    });

    it("survives 128 rejected requests and remains operational", async () => {
        await withRestrictedRenderer(f => {
            const previous = f.renderer.viewport;

            for (let index = 0; index < 128; index++) {
                expect(() => {
                    f.renderer.resize({
                        width: 1025 + index,
                        height: 600,
                        resolution: 2
                    });
                }).toThrow(RangeError);

                expect(f.renderer.viewport).toBe(previous);
                expect(f.renderer.state).toBe("ready");
                expect(f.renderer.failure).toBeNull();
            }

            expect(f.resize).toHaveBeenCalledOnce();
            expect(f.destroy).not.toHaveBeenCalled();

            f.renderer.render(createEmptyRenderFrame());

            expect(f.render).toHaveBeenCalledOnce();

            f.renderer.resize({
                width: 640,
                height: 480,
                resolution: 1
            });

            expect(f.resize).toHaveBeenCalledTimes(2);
            expect(f.renderer.state).toBe("ready");
        });
    });

    it("normalizes sub-unit DPR requests within the physical budget", async () => {
        await withRestrictedRenderer(f => {
            f.renderer.resize({
                width: 800,
                height: 600,
                resolution: 0.75
            });

            const effective = f.renderer.viewport!;

            expect(effective.width).toBe(800);
            expect(effective.height).toBe(600);

            expect(effective.resolution)
                .toBeGreaterThan(0);

            expect(effective.resolution)
                .toBeLessThanOrEqual(1);

            expect(
                Math.ceil(800 * effective.resolution)
            ).toBeLessThanOrEqual(1024);

            expect(
                Math.ceil(600 * effective.resolution)
            ).toBeLessThanOrEqual(1024);

            expect(f.resize).toHaveBeenLastCalledWith(
                800,
                600,
                effective.resolution
            );

            expect(f.renderer.state).toBe("ready");
            expect(f.renderer.failure).toBeNull();
        });
    });
});
