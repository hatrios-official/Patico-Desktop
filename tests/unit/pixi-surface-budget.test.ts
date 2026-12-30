import {
    describe,
    expect,
    it,
    vi
} from "vitest";

import type { Application } from "pixi.js";

import {
    createGraphicsConfiguration,
    createPixiApplicationOptions,
    initializePixiApplication,
    PixiGraphicsRenderer,
    planGraphicsSurface,
    fitsGraphicsSurfaceBudget
} from "@patico/renderer";

import type {
    PixiApplicationFactory,
    GraphicsViewport
} from "@patico/renderer";

const configuration = createGraphicsConfiguration();

const largeViewport: GraphicsViewport = {
    width: 3840,
    height: 2160,
    resolution: 2
};

const impossibleViewport: GraphicsViewport = {
    width: 7680,
    height: 4320,
    resolution: 2
};

function fixture() {
    const init = vi.fn(async () => {});
    const destroy = vi.fn();
    const stop = vi.fn();

    const application = {
        init,
        destroy,
        ticker: { stop },
        canvas: { style: {} },
        renderer: {
            resize: vi.fn(),
            gl: {
                MAX_TEXTURE_SIZE: 3379,
                MAX_RENDERBUFFER_SIZE: 34024,
                MAX_VIEWPORT_DIMS: 3386,
                getParameter: vi.fn(
                    (parameter: number) =>
                        parameter === 3386
                            ? new Int32Array([8192, 8192])
                            : 8192
                ),
                getContextAttributes: vi.fn(
                    () => ({ alpha: true })
                )
            }
        }
    } as unknown as Application;

    const factory: PixiApplicationFactory = {
        create: vi.fn(async () => application),
        isWebGL: vi.fn(() => true)
    };

    return {
        init,
        destroy,
        stop,
        application,
        factory,
        renderer: new PixiGraphicsRenderer(factory)
    };
}

describe("Pixi preventive surface budget", () => {
    it.each([
        [1280, 720, 2],
        [1920, 1080, 2],
        [2560, 1440, 2],
        [3840, 2160, 2],
        [3840, 2160, 4],
        [1366, 768, 1.5]
    ])(
        "plans adapter surface %s x %s at DPR %s",
        (width, height, resolution) => {
            const input = {
                width,
                height,
                resolution
            };

            const options = createPixiApplicationOptions(
                input,
                configuration
            );

            const plan = planGraphicsSurface(
                input,
                configuration
            );

            expect(options.width).toBe(width);
            expect(options.height).toBe(height);

            expect(options.resolution).toBe(
                plan.viewport.resolution
            );

            expect(
                fitsGraphicsSurfaceBudget({
                    width,
                    height,
                    resolution: options.resolution!
                })
            ).toBe(true);
        }
    );

    it("rejects infeasible adapter options", () => {
        expect(() =>
            createPixiApplicationOptions(
                impossibleViewport,
                configuration
            )
        ).toThrow(RangeError);
    });

    it("rejects infeasible initialization before factory creation", async () => {
        const f = fixture();

        await expect(
            initializePixiApplication(
                impossibleViewport,
                configuration,
                f.factory
            )
        ).rejects.toThrow(RangeError);

        expect(f.factory.create).not.toHaveBeenCalled();
        expect(f.init).not.toHaveBeenCalled();
        expect(f.destroy).not.toHaveBeenCalled();
    });

    it("passes the planned resolution to PixiJS", async () => {
        const f = fixture();

        const plan = planGraphicsSurface(
            largeViewport,
            configuration
        );

        const application = await initializePixiApplication(
            largeViewport,
            configuration,
            f.factory
        );

        expect(application).toBe(f.application);

        expect(f.init).toHaveBeenCalledWith(
            expect.objectContaining({
                width: largeViewport.width,
                height: largeViewport.height,
                resolution: plan.viewport.resolution
            })
        );

        expect(f.stop).toHaveBeenCalledOnce();

        application.destroy();
    });

    it("rejects coordinator allocation before lifecycle transition", async () => {
        const f = fixture();

        await expect(
            f.renderer.initialize(
                impossibleViewport,
                configuration
            )
        ).rejects.toThrow(RangeError);

        expect(f.renderer.state).toBe("created");
        expect(f.renderer.viewport).toBeNull();
        expect(f.renderer.canvas).toBeNull();
        expect(f.factory.create).not.toHaveBeenCalled();
        expect(f.init).not.toHaveBeenCalled();

        await f.renderer.destroy();
    });

    it("publishes the effective planned viewport", async () => {
        const f = fixture();

        const plan = planGraphicsSurface(
            largeViewport,
            configuration
        );

        await f.renderer.initialize(
            largeViewport,
            configuration
        );

        expect(f.renderer.state).toBe("ready");
        expect(f.renderer.viewport).toEqual(plan.viewport);

        expect(f.init).toHaveBeenCalledWith(
            expect.objectContaining({
                width: 64,
                height: 64,
                resolution: 1
            })
        );

        expect(
            Object.isFrozen(f.renderer.viewport)
        ).toBe(true);

        await f.renderer.destroy();

        expect(f.destroy).toHaveBeenCalledOnce();
    });

    it("preserves the original viewport and configuration", async () => {
        const f = fixture();

        const input = Object.freeze({
            ...largeViewport
        });

        const settings = Object.freeze({
            ...configuration
        });

        const before = JSON.stringify({
            input,
            settings
        });

        await f.renderer.initialize(input, settings);

        expect(
            JSON.stringify({ input, settings })
        ).toBe(before);

        expect(f.renderer.viewport).not.toBe(input);

        await f.renderer.destroy();
    });

    it("allows valid initialization after preventive rejection", async () => {
        const f = fixture();

        await expect(
            f.renderer.initialize(
                impossibleViewport,
                configuration
            )
        ).rejects.toThrow(RangeError);

        await f.renderer.initialize(
            {
                width: 320,
                height: 180,
                resolution: 1
            },
            configuration
        );

        expect(f.renderer.state).toBe("ready");
        expect(f.factory.create).toHaveBeenCalledOnce();

        await f.renderer.destroy();
    });
});
