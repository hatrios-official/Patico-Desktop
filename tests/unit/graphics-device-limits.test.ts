import {
    describe,
    expect,
    it,
    vi
} from "vitest";

import {
    readWebGLDeviceLimits,
    deriveGraphicsDeviceBudget,
    DEFAULT_GRAPHICS_SURFACE_BUDGET,
    createGraphicsConfiguration,
    planGraphicsSurface
} from "@patico/renderer";

import type {
    GraphicsDeviceLimits
} from "@patico/renderer";

const defaults: GraphicsDeviceLimits = {
    maxTextureSize: 8192,
    maxRenderbufferSize: 8192,
    maxViewportWidth: 8192,
    maxViewportHeight: 8192
};

function fixture(
    texture: unknown = 8192,
    renderbuffer: unknown = 8192,
    viewport: unknown = new Int32Array([8192, 8192])
) {
    return {
        MAX_TEXTURE_SIZE: 3379,
        MAX_RENDERBUFFER_SIZE: 34024,
        MAX_VIEWPORT_DIMS: 3386,

        getParameter: vi.fn((parameter: number) => {
            const values = new Map<number, unknown>([
                [3379, texture],
                [34024, renderbuffer],
                [3386, viewport]
            ]);

            return values.get(parameter);
        })
    };
}

describe("WebGL device capability queries", () => {
    it("queries all three WebGL parameters", () => {
        const gl = fixture();

        expect(readWebGLDeviceLimits(gl)).toEqual(
            defaults
        );

        expect(gl.getParameter.mock.calls).toEqual([
            [3379],
            [34024],
            [3386]
        ]);
    });

    it("preserves asymmetric viewport limits", () => {
        expect(
            readWebGLDeviceLimits(
                fixture(
                    16384,
                    4096,
                    new Int32Array([4096, 2048])
                )
            )
        ).toEqual({
            maxTextureSize: 16384,
            maxRenderbufferSize: 4096,
            maxViewportWidth: 4096,
            maxViewportHeight: 2048
        });
    });

    it("returns immutable device limits", () => {
        expect(
            Object.isFrozen(
                readWebGLDeviceLimits(fixture())
            )
        ).toBe(true);
    });

    it.each([
        0,
        -1,
        1.5,
        NaN,
        Infinity,
        Number.MAX_SAFE_INTEGER + 1,
        null,
        "8192",
        true
    ])("rejects invalid texture limit %s", (value) => {
        expect(() =>
            readWebGLDeviceLimits(fixture(value))
        ).toThrow(RangeError);
    });

    it.each([
        0,
        -1,
        1.5,
        NaN,
        Infinity,
        null,
        "8192"
    ])("rejects invalid renderbuffer limit %s", (value) => {
        expect(() =>
            readWebGLDeviceLimits(
                fixture(8192, value)
            )
        ).toThrow(RangeError);
    });

    it.each([
        null,
        [8192, 8192],
        new Int32Array([]),
        new Int32Array([8192]),
        new Int32Array([8192, 8192, 8192]),
        new Int32Array([0, 8192]),
        new Int32Array([8192, 0]),
        new Int32Array([-1, 8192]),
        new Int32Array([8192, -1])
    ])("rejects invalid viewport limits %s", (value) => {
        expect(() =>
            readWebGLDeviceLimits(
                fixture(8192, 8192, value)
            )
        ).toThrow(RangeError);
    });

    it("propagates capability query failures", () => {
        const gl = fixture();
        const failure = new Error("Context unavailable");

        gl.getParameter.mockImplementationOnce(() => {
            throw failure;
        });

        expect(() =>
            readWebGLDeviceLimits(gl)
        ).toThrow(failure);
    });
});

describe("Effective graphics device budget", () => {
    it("preserves the default application budget", () => {
        expect(
            deriveGraphicsDeviceBudget(defaults)
        ).toEqual(
            DEFAULT_GRAPHICS_SURFACE_BUDGET
        );
    });

    it("never expands the configured budget", () => {
        expect(
            deriveGraphicsDeviceBudget({
                maxTextureSize: 32768,
                maxRenderbufferSize: 32768,
                maxViewportWidth: 32768,
                maxViewportHeight: 32768
            })
        ).toEqual(
            DEFAULT_GRAPHICS_SURFACE_BUDGET
        );
    });

    it("restricts surfaces by texture dimensions", () => {
        expect(
            deriveGraphicsDeviceBudget({
                ...defaults,
                maxTextureSize: 2048
            })
        ).toEqual({
            maxPhysicalWidth: 2048,
            maxPhysicalHeight: 2048,
            maxPixels: 4194304
        });
    });

    it("restricts surfaces by renderbuffer dimensions", () => {
        expect(
            deriveGraphicsDeviceBudget({
                ...defaults,
                maxRenderbufferSize: 1024
            })
        ).toEqual({
            maxPhysicalWidth: 1024,
            maxPhysicalHeight: 1024,
            maxPixels: 1048576
        });
    });

    it("restricts width and height independently", () => {
        expect(
            deriveGraphicsDeviceBudget({
                ...defaults,
                maxViewportWidth: 4096,
                maxViewportHeight: 1024
            })
        ).toEqual({
            maxPhysicalWidth: 4096,
            maxPhysicalHeight: 1024,
            maxPixels: 4194304
        });
    });

    it("combines all restrictions", () => {
        expect(
            deriveGraphicsDeviceBudget({
                maxTextureSize: 4096,
                maxRenderbufferSize: 2048,
                maxViewportWidth: 1024,
                maxViewportHeight: 8192
            })
        ).toEqual({
            maxPhysicalWidth: 1024,
            maxPhysicalHeight: 2048,
            maxPixels: 2097152
        });
    });

    it("respects a smaller custom pixel budget", () => {
        expect(
            deriveGraphicsDeviceBudget(defaults, {
                maxPhysicalWidth: 1920,
                maxPhysicalHeight: 1080,
                maxPixels: 1000000
            })
        ).toEqual({
            maxPhysicalWidth: 1920,
            maxPhysicalHeight: 1080,
            maxPixels: 1000000
        });
    });

    it("supports the smallest valid device", () => {
        expect(
            deriveGraphicsDeviceBudget({
                maxTextureSize: 1,
                maxRenderbufferSize: 1,
                maxViewportWidth: 1,
                maxViewportHeight: 1
            })
        ).toEqual({
            maxPhysicalWidth: 1,
            maxPhysicalHeight: 1,
            maxPixels: 1
        });
    });

    it("avoids unsafe intermediate multiplication", () => {
        const maximum = Number.MAX_SAFE_INTEGER;

        expect(
            deriveGraphicsDeviceBudget(
                {
                    maxTextureSize: maximum,
                    maxRenderbufferSize: maximum,
                    maxViewportWidth: maximum,
                    maxViewportHeight: maximum
                },
                {
                    maxPhysicalWidth: maximum,
                    maxPhysicalHeight: maximum,
                    maxPixels: 8388608
                }
            ).maxPixels
        ).toBe(8388608);
    });

    it.each([
        "maxTextureSize",
        "maxRenderbufferSize",
        "maxViewportWidth",
        "maxViewportHeight"
    ] as const)("rejects invalid device field %s", (key) => {
        expect(() =>
            deriveGraphicsDeviceBudget({
                ...defaults,
                [key]: 0
            })
        ).toThrow(RangeError);
    });

    it("rejects invalid custom budgets", () => {
        expect(() =>
            deriveGraphicsDeviceBudget(defaults, {
                maxPhysicalWidth: 8192,
                maxPhysicalHeight: 8192,
                maxPixels: 0
            })
        ).toThrow(RangeError);
    });

    it("returns immutable budgets without mutating inputs", () => {
        const limits = Object.freeze({
            ...defaults
        });

        const budget = Object.freeze({
            ...DEFAULT_GRAPHICS_SURFACE_BUDGET
        });

        const before = JSON.stringify({ limits, budget });

        const result = deriveGraphicsDeviceBudget(
            limits,
            budget
        );

        expect(Object.isFrozen(result)).toBe(true);

        expect(
            JSON.stringify({ limits, budget })
        ).toBe(before);

        expect(result).not.toBe(budget);
    });

    it("reduces DPR according to device restrictions", () => {
        const budget = deriveGraphicsDeviceBudget({
            ...defaults,
            maxRenderbufferSize: 2048
        });

        const plan = planGraphicsSurface(
            {
                width: 1920,
                height: 1080,
                resolution: 2
            },
            createGraphicsConfiguration(),
            budget
        );

        expect(plan.viewport.resolution).toBeGreaterThan(1);
        expect(plan.viewport.resolution).toBeLessThan(2);
        expect(plan.estimate.physicalWidth).toBeLessThanOrEqual(2048);
        expect(plan.estimate.physicalHeight).toBeLessThanOrEqual(2048);
        expect(plan.estimate.pixels).toBeLessThanOrEqual(
            budget.maxPixels
        );
    });

    it("rejects surfaces unsupported at minimum DPR", () => {
        const budget = deriveGraphicsDeviceBudget({
            ...defaults,
            maxRenderbufferSize: 1024
        });

        expect(() =>
            planGraphicsSurface(
                {
                    width: 1920,
                    height: 1080,
                    resolution: 2
                },
                createGraphicsConfiguration(),
                budget
            )
        ).toThrow(RangeError);
    });
});
