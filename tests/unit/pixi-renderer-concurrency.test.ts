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
    PixiApplicationFactory
} from "@patico/renderer";

function deferred<T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;

    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });

    return {
        promise,
        resolve,
        reject
    };
}

const viewport = {
    width: 320,
    height: 180,
    resolution: 1
};

const configuration = createGraphicsConfiguration();

function fixture() {
    const initialization = deferred<void>();
    const entered = deferred<void>();

    const init = vi.fn(() => {
        entered.resolve(undefined);
        return initialization.promise;
    });

    const destroy = vi.fn();
    const stop = vi.fn();
    const render = vi.fn();
    const resize = vi.fn();

    const canvas = {
        style: {}
    };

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

                getParameter: vi.fn(
                    (parameter: number) =>
                        parameter === 3386
                            ? new Int32Array([8192, 8192])
                            : 8192
                ),

                getContextAttributes: vi.fn(() => ({
                    alpha: true
                }))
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
        factory,
        application,
        initialization,
        entered,
        init,
        destroy,
        stop,
        render,
        resize
    };
}

async function ready(
    instance: ReturnType<typeof fixture>
): Promise<void> {
    const task = instance.renderer.initialize(
        viewport,
        configuration
    );

    instance.initialization.resolve(undefined);

    await task;
}

describe("Pixi renderer initialization concurrency", () => {
    it("enters initializing before acquisition completes", async () => {
        const f = fixture();

        const task = f.renderer.initialize(
            viewport,
            configuration
        );

        expect(f.renderer.state).toBe("initializing");
        expect(f.renderer.canvas).toBeNull();

        f.initialization.resolve(undefined);

        await task;

        expect(f.renderer.state).toBe("ready");

        await f.renderer.destroy();
    });

    it("rejects a concurrent initialization", async () => {
        const f = fixture();

        const first = f.renderer.initialize(
            viewport,
            configuration
        );

        await expect(
            f.renderer.initialize(
                viewport,
                configuration
            )
        ).rejects.toThrow();

        f.initialization.resolve(undefined);

        await first;

        expect(f.factory.create).toHaveBeenCalledTimes(1);

        await f.renderer.destroy();
    });

    it("rejects initialization after readiness", async () => {
        const f = fixture();

        await ready(f);

        await expect(
            f.renderer.initialize(
                viewport,
                configuration
            )
        ).rejects.toThrow();

        expect(f.factory.create).toHaveBeenCalledTimes(1);

        await f.renderer.destroy();
    });

    it("rejects initialization after destruction", async () => {
        const f = fixture();

        await f.renderer.destroy();

        await expect(
            f.renderer.initialize(
                viewport,
                configuration
            )
        ).rejects.toThrow();

        expect(f.factory.create).not.toHaveBeenCalled();
    });

    it("rejects rendering during initialization", async () => {
        const f = fixture();

        const task = f.renderer.initialize(
            viewport,
            configuration
        );

        expect(() => {
            f.renderer.render(createEmptyRenderFrame());
        }).toThrow();

        expect(f.render).not.toHaveBeenCalled();

        f.initialization.resolve(undefined);

        await task;
        await f.renderer.destroy();
    });

    it("rejects resizing during initialization", async () => {
        const f = fixture();

        const task = f.renderer.initialize(
            viewport,
            configuration
        );

        expect(() => {
            f.renderer.resize(viewport);
        }).toThrow();

        expect(f.resize).not.toHaveBeenCalled();

        f.initialization.resolve(undefined);

        await task;
        await f.renderer.destroy();
    });
});

describe("Pixi renderer destruction concurrency", () => {
    it("destroys an instance before initialization", async () => {
        const f = fixture();

        await f.renderer.destroy();

        expect(f.renderer.state).toBe("destroyed");
        expect(f.factory.create).not.toHaveBeenCalled();
        expect(f.destroy).not.toHaveBeenCalled();
    });

    it("shares concurrent destruction promises", async () => {
        const f = fixture();

        await ready(f);

        const first = f.renderer.destroy();
        const second = f.renderer.destroy();

        expect(first).toBe(second);

        await Promise.all([first, second]);

        expect(f.destroy).toHaveBeenCalledTimes(1);
    });

    it("supports repeated destruction after completion", async () => {
        const f = fixture();

        await ready(f);

        await f.renderer.destroy();
        await f.renderer.destroy();
        await f.renderer.destroy();

        expect(f.destroy).toHaveBeenCalledTimes(1);
        expect(f.renderer.state).toBe("destroyed");
    });

    it("waits for pending initialization before cleanup", async () => {
        const f = fixture();

        const initialization = f.renderer.initialize(
            viewport,
            configuration
        );

        const rejected = expect(
            initialization
        ).rejects.toThrow("interrupted");

        await f.entered.promise;

        const destruction = f.renderer.destroy();

        expect(f.renderer.state).toBe("destroying");
        expect(f.destroy).not.toHaveBeenCalled();

        f.initialization.resolve(undefined);

        await rejected;
        await destruction;

        expect(f.destroy).toHaveBeenCalledTimes(1);
        expect(f.renderer.state).toBe("destroyed");
    });

    it("never exposes an interrupted application as ready", async () => {
        const f = fixture();

        const initialization = f.renderer.initialize(
            viewport,
            configuration
        );

        const rejected = expect(
            initialization
        ).rejects.toThrow("interrupted");

        const destruction = f.renderer.destroy();

        f.initialization.resolve(undefined);

        await rejected;
        await destruction;

        expect(f.renderer.canvas).toBeNull();
        expect(f.renderer.viewport).toBeNull();
        expect(f.renderer.capabilities).toBeNull();
        expect(f.renderer.state).toBe("destroyed");
    });

    it("coalesces 100 simultaneous destruction requests", async () => {
        const f = fixture();

        await ready(f);

        const tasks = Array.from(
            { length: 100 },
            () => f.renderer.destroy()
        );

        expect(new Set(tasks).size).toBe(1);

        await Promise.all(tasks);

        expect(f.destroy).toHaveBeenCalledTimes(1);
    });

    it("rejects rendering while destruction is pending", async () => {
        const f = fixture();

        await ready(f);

        const task = f.renderer.destroy();

        expect(() => {
            f.renderer.render(createEmptyRenderFrame());
        }).toThrow();

        expect(f.render).not.toHaveBeenCalled();

        await task;
    });

    it("rejects resizing while destruction is pending", async () => {
        const f = fixture();

        await ready(f);

        const task = f.renderer.destroy();

        expect(() => {
            f.renderer.resize(viewport);
        }).toThrow();

        expect(f.resize).toHaveBeenCalledTimes(1);
        expect(f.resize).toHaveBeenNthCalledWith(
            1, 320, 180, 1
        );

        await task;
    });
});

describe("Pixi renderer concurrent failures", () => {
    it("preserves initialization failure", async () => {
        const f = fixture();

        const error = new Error("Initialization failed");

        const task = f.renderer.initialize(
            viewport,
            configuration
        );

        const rejected = expect(task).rejects.toBe(error);

        f.initialization.reject(error);

        await rejected;

        expect(f.renderer.state).toBe("failed");
        expect(f.renderer.failure).toBe(error);
        expect(f.destroy).toHaveBeenCalledTimes(1);

        await f.renderer.destroy();

        expect(f.destroy).toHaveBeenCalledTimes(1);
    });

    it("continues destruction after pending initialization fails", async () => {
        const f = fixture();

        const error = new Error("Pending initialization failed");

        const task = f.renderer.initialize(
            viewport,
            configuration
        );

        const rejected = expect(task).rejects.toBe(error);

        await f.entered.promise;

        const destruction = f.renderer.destroy();

        f.initialization.reject(error);

        await rejected;
        await destruction;

        expect(f.renderer.state).toBe("destroyed");
        expect(f.destroy).toHaveBeenCalledTimes(1);
    });

    it("propagates destruction failure to concurrent callers", async () => {
        const f = fixture();

        await ready(f);

        const error = new Error("Cleanup failed");

        f.destroy.mockImplementationOnce(() => {
            throw error;
        });

        const first = f.renderer.destroy();
        const second = f.renderer.destroy();

        expect(first).toBe(second);

        await Promise.all([
            expect(first).rejects.toBe(error),
            expect(second).rejects.toBe(error)
        ]);

        expect(f.renderer.state).toBe("failed");
        expect(f.renderer.failure).toBe(error);
        expect(f.destroy).toHaveBeenCalledTimes(1);
    });

    it("does not expose resource references after cleanup failure", async () => {
        const f = fixture();

        await ready(f);

        f.destroy.mockImplementationOnce(() => {
            throw new Error("Cleanup failed");
        });

        await expect(
            f.renderer.destroy()
        ).rejects.toThrow("Cleanup failed");

        expect(f.renderer.canvas).toBeNull();
        expect(f.renderer.viewport).toBeNull();
        expect(f.renderer.capabilities).toBeNull();
    });
});

describe("Pixi renderer instance isolation", () => {
    it("initializes independent instances concurrently", async () => {
        const instances = Array.from(
            { length: 32 },
            () => fixture()
        );

        await Promise.all(instances.map(ready));

        expect(
            new Set(
                instances.map(f => f.renderer.canvas)
            ).size
        ).toBe(32);

        for (const f of instances) {
            expect(f.renderer.state).toBe("ready");
            expect(f.factory.create).toHaveBeenCalledTimes(1);
        }

        await Promise.all(
            instances.map(f => f.renderer.destroy())
        );

        for (const f of instances) {
            expect(f.destroy).toHaveBeenCalledTimes(1);
            expect(f.renderer.state).toBe("destroyed");
        }
    });

    it("isolates destruction from other active instances", async () => {
        const first = fixture();
        const second = fixture();

        await Promise.all([
            ready(first),
            ready(second)
        ]);

        await first.renderer.destroy();

        expect(first.renderer.state).toBe("destroyed");
        expect(second.renderer.state).toBe("ready");

        second.renderer.render(createEmptyRenderFrame());

        expect(second.render).toHaveBeenCalledTimes(1);
        expect(second.destroy).not.toHaveBeenCalled();

        await second.renderer.destroy();
    });
});
