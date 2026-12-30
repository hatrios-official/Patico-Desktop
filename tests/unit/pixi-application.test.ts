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
    destroyPixiApplication,
    type PixiApplicationFactory
} from "@patico/renderer";

const viewport = {
    width: 1920,
    height: 1080,
    resolution: 1.5
};

const configuration = createGraphicsConfiguration();

function fixture() {
    const init = vi.fn(async () => {});
    const stop = vi.fn();
    const destroy = vi.fn();

    const application = {
        init,
        ticker: { stop },
        destroy
    } as unknown as Application;

    const create = vi.fn(async () => application);
    const isWebGL = vi.fn(() => true);

    const factory: PixiApplicationFactory = {
        create,
        isWebGL
    };

    return {
        application,
        factory,
        init,
        stop,
        destroy,
        create,
        isWebGL
    };
}

describe("Pixi application: options", () => {
    it("preserves logical dimensions", () => {
        const options = createPixiApplicationOptions(
            viewport,
            configuration
        );

        expect(options.width).toBe(1920);
        expect(options.height).toBe(1080);
    });

    it("preserves valid resolution", () => {
        expect(
            createPixiApplicationOptions(
                viewport,
                configuration
            ).resolution
        ).toBe(1.5);
    });

    it("limits excessive device resolution", () => {
        expect(
            createPixiApplicationOptions(
                { ...viewport, resolution: 4 },
                configuration
            ).resolution
        ).toBe(2);
    });

    it("uses transparent background", () => {
        expect(
            createPixiApplicationOptions(
                viewport,
                configuration
            ).backgroundAlpha
        ).toBe(0);
    });

    it("disables antialiasing by default", () => {
        expect(
            createPixiApplicationOptions(
                viewport,
                configuration
            ).antialias
        ).toBe(false);
    });

    it("uses manual render scheduling", () => {
        const options = createPixiApplicationOptions(
            viewport,
            configuration
        );

        expect(options.autoStart).toBe(false);
        expect(options.sharedTicker).toBe(false);
    });

    it("restricts backend selection to WebGL", () => {
        expect(
            createPixiApplicationOptions(
                viewport,
                configuration
            ).preference
        ).toEqual(["webgl"]);
    });

    it.each(["canvas2d", "webgpu"] as const)(
        "rejects unsupported backend %s",
        preferredBackend => {
            expect(() =>
                createPixiApplicationOptions(
                    viewport,
                    {
                        ...configuration,
                        preferredBackend
                    }
                )
            ).toThrow("requires WebGL");
        }
    );

    it("rejects invalid viewport", () => {
        expect(() =>
            createPixiApplicationOptions(
                { ...viewport, width: 0 },
                configuration
            )
        ).toThrow();
    });

    it("rejects invalid configuration", () => {
        expect(() =>
            createPixiApplicationOptions(
                viewport,
                { ...configuration, backgroundAlpha: 2 }
            )
        ).toThrow();
    });

    it("preserves supported configuration overrides", () => {
        const options = createPixiApplicationOptions(
            viewport,
            createGraphicsConfiguration({
                autoDensity: false,
                antialias: true,
                backgroundAlpha: 0.5,
                powerPreference: "high-performance"
            })
        );

        expect(options.autoDensity).toBe(false);
        expect(options.antialias).toBe(true);
        expect(options.backgroundAlpha).toBe(0.5);
        expect(options.powerPreference).toBe(
            "high-performance"
        );
    });

    it("does not mutate input configuration", () => {
        const before = JSON.stringify(configuration);

        createPixiApplicationOptions(
            viewport,
            configuration
        );

        expect(JSON.stringify(configuration)).toBe(before);
    });
});

describe("Pixi application: initialization", () => {
    it("creates and initializes an application", async () => {
        const f = fixture();

        const result = await initializePixiApplication(
            viewport,
            configuration,
            f.factory
        );

        expect(result).toBe(f.application);
        expect(f.create).toHaveBeenCalledTimes(1);
        expect(f.init).toHaveBeenCalledTimes(1);
        expect(f.isWebGL).toHaveBeenCalledWith(f.application);
        expect(f.stop).toHaveBeenCalledTimes(1);
        expect(f.destroy).not.toHaveBeenCalled();
    });

    it("passes normalized options to initialization", async () => {
        const f = fixture();

        await initializePixiApplication(
            viewport,
            configuration,
            f.factory
        );

        expect(f.init).toHaveBeenCalledWith(
            createPixiApplicationOptions(
                viewport,
                configuration
            )
        );
    });

    it("validates input before creating resources", async () => {
        const f = fixture();

        await expect(
            initializePixiApplication(
                { ...viewport, height: 0 },
                configuration,
                f.factory
            )
        ).rejects.toThrow();

        expect(f.create).not.toHaveBeenCalled();
    });

    it("propagates application creation failure", async () => {
        const f = fixture();
        const error = new Error("Creation failed");

        f.create.mockRejectedValueOnce(error);

        await expect(
            initializePixiApplication(
                viewport,
                configuration,
                f.factory
            )
        ).rejects.toBe(error);

        expect(f.init).not.toHaveBeenCalled();
    });

    it("cleans up after initialization failure", async () => {
        const f = fixture();
        const error = new Error("Initialization failed");

        f.init.mockRejectedValueOnce(error);

        await expect(
            initializePixiApplication(
                viewport,
                configuration,
                f.factory
            )
        ).rejects.toBe(error);

        expect(f.destroy).toHaveBeenCalledTimes(1);
    });

    it("rejects unexpected renderer backend", async () => {
        const f = fixture();

        f.isWebGL.mockReturnValueOnce(false);

        await expect(
            initializePixiApplication(
                viewport,
                configuration,
                f.factory
            )
        ).rejects.toThrow("Unexpected Pixi graphics backend");

        expect(f.destroy).toHaveBeenCalledTimes(1);
        expect(f.stop).not.toHaveBeenCalled();
    });

    it("cleans up after ticker failure", async () => {
        const f = fixture();
        const error = new Error("Ticker failed");

        f.stop.mockImplementationOnce(() => {
            throw error;
        });

        await expect(
            initializePixiApplication(
                viewport,
                configuration,
                f.factory
            )
        ).rejects.toBe(error);

        expect(f.destroy).toHaveBeenCalledTimes(1);
    });

    it("preserves initialization and cleanup errors", async () => {
        const f = fixture();

        const original = new Error("Initialization failed");
        const cleanup = new Error("Cleanup failed");

        f.init.mockRejectedValueOnce(original);

        f.destroy.mockImplementationOnce(() => {
            throw cleanup;
        });

        await expect(
            initializePixiApplication(
                viewport,
                configuration,
                f.factory
            )
        ).rejects.toMatchObject({
            name: "AggregateError",
            errors: [original, cleanup]
        });
    });
});

describe("Pixi application: destruction", () => {
    it("destroys the owned application", () => {
        const f = fixture();

        destroyPixiApplication(f.application);

        expect(f.destroy).toHaveBeenCalledTimes(1);
        expect(f.destroy).toHaveBeenCalledWith(
            { removeView: true },
            { children: true }
        );
    });

    it("propagates destruction errors", () => {
        const f = fixture();
        const error = new Error("Destruction failed");

        f.destroy.mockImplementationOnce(() => {
            throw error;
        });

        expect(() =>
            destroyPixiApplication(f.application)
        ).toThrow(error);
    });
});

describe("Pixi application: power preference compatibility", () => {
    it("omits power preference when using the default policy", () => {
        const options = createPixiApplicationOptions(
            viewport,
            createGraphicsConfiguration({
                powerPreference: "default"
            })
        );

        expect(options).not.toHaveProperty("powerPreference");
    });

    it("preserves the low-power policy", () => {
        const options = createPixiApplicationOptions(
            viewport,
            createGraphicsConfiguration({
                powerPreference: "low-power"
            })
        );

        expect(options.powerPreference).toBe("low-power");
    });

    it("preserves the high-performance policy", () => {
        const options = createPixiApplicationOptions(
            viewport,
            createGraphicsConfiguration({
                powerPreference: "high-performance"
            })
        );

        expect(options.powerPreference).toBe("high-performance");
    });
});
