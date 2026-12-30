/// <reference path="../../packages/renderer/src/pixi-csp.d.ts" />

import {
    beforeEach,
    describe,
    expect,
    it,
    vi
} from "vitest";

import type { Application } from "pixi.js";

const mocks = vi.hoisted(() => {
    const init = vi.fn(async () => {});
    const stop = vi.fn();
    const destroy = vi.fn();
    const constructorCall = vi.fn();
    const cspLoaded = vi.fn();

    class MockWebGLRenderer {}

    class MockApplication {
        renderer: unknown = new MockWebGLRenderer();

        ticker = {
            stop
        };

        init = init;
        destroy = destroy;

        constructor() {
            constructorCall();
        }
    }

    return {
        init,
        stop,
        destroy,
        constructorCall,
        cspLoaded,
        MockApplication,
        MockWebGLRenderer
    };
});

vi.mock("pixi.js/unsafe-eval", () => {
    mocks.cspLoaded();

    return {};
});

vi.mock("pixi.js", () => ({
    Application: mocks.MockApplication,
    WebGLRenderer: mocks.MockWebGLRenderer
}));

import {
    createGraphicsConfiguration,
    createPixiApplicationOptions,
    destroyPixiApplication,
    initializePixiApplication,
    loadPixiApplicationFactory
} from "@patico/renderer";

const viewport = {
    width: 320,
    height: 180,
    resolution: 1
};

const configuration = createGraphicsConfiguration();

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Pixi dynamic application factory", () => {
    it("loads the CSP compatibility module", async () => {
        await loadPixiApplicationFactory();

        expect(mocks.cspLoaded).toHaveBeenCalledTimes(1);
    });

    it("returns the expected factory interface", async () => {
        const factory = await loadPixiApplicationFactory();

        expect(typeof factory.create).toBe("function");
        expect(typeof factory.isWebGL).toBe("function");
    });

    it("does not create an application during factory loading", async () => {
        await loadPixiApplicationFactory();

        expect(mocks.constructorCall).not.toHaveBeenCalled();
    });

    it("creates an application on explicit request", async () => {
        const factory = await loadPixiApplicationFactory();

        const application = await factory.create();

        expect(application).toBeInstanceOf(
            mocks.MockApplication
        );

        expect(mocks.constructorCall).toHaveBeenCalledTimes(1);
    });

    it("creates independent application instances", async () => {
        const factory = await loadPixiApplicationFactory();

        const first = await factory.create();
        const second = await factory.create();

        expect(first).not.toBe(second);

        expect(mocks.constructorCall).toHaveBeenCalledTimes(2);
    });

    it("recognizes a WebGL renderer", async () => {
        const factory = await loadPixiApplicationFactory();

        const application = await factory.create();

        expect(factory.isWebGL(application)).toBe(true);
    });

    it("rejects a non-WebGL renderer", async () => {
        const factory = await loadPixiApplicationFactory();

        const application = {
            renderer: {}
        } as unknown as Application;

        expect(factory.isWebGL(application)).toBe(false);
    });

    it("rejects a missing renderer", async () => {
        const factory = await loadPixiApplicationFactory();

        const application = {
            renderer: undefined
        } as unknown as Application;

        expect(factory.isWebGL(application)).toBe(false);
    });
});

describe("Pixi default application initialization", () => {
    it("initializes without an injected factory", async () => {
        const application = await initializePixiApplication(
            viewport,
            configuration
        );

        expect(application).toBeInstanceOf(
            mocks.MockApplication
        );

        expect(mocks.init).toHaveBeenCalledTimes(1);
        expect(mocks.stop).toHaveBeenCalledTimes(1);
    });

    it("passes the expected initialization options", async () => {
        await initializePixiApplication(
            viewport,
            configuration
        );

        expect(mocks.init).toHaveBeenCalledWith(
            createPixiApplicationOptions(
                viewport,
                configuration
            )
        );
    });

    it("validates input before application creation", async () => {
        await expect(
            initializePixiApplication(
                { ...viewport, width: 0 },
                configuration
            )
        ).rejects.toThrow();

        expect(mocks.constructorCall).not.toHaveBeenCalled();
    });

    it("preserves initialization errors", async () => {
        const error = new Error("Default initialization failed");

        mocks.init.mockRejectedValueOnce(error);

        await expect(
            initializePixiApplication(
                viewport,
                configuration
            )
        ).rejects.toBe(error);

        expect(mocks.destroy).toHaveBeenCalledTimes(1);
    });

    it("preserves initialization and cleanup failures", async () => {
        const original = new Error("Initialization failed");
        const cleanup = new Error("Cleanup failed");

        mocks.init.mockRejectedValueOnce(original);

        mocks.destroy.mockImplementationOnce(() => {
            throw cleanup;
        });

        await expect(
            initializePixiApplication(
                viewport,
                configuration
            )
        ).rejects.toMatchObject({
            name: "AggregateError",
            errors: [original, cleanup]
        });
    });

    it("supports explicit destruction of the returned application", async () => {
        const application = await initializePixiApplication(
            viewport,
            configuration
        );

        destroyPixiApplication(application);

        expect(mocks.destroy).toHaveBeenCalledWith(
            { removeView: true },
            { children: true }
        );
    });
});
