import {
    describe,
    expect,
    it
} from "vitest";

import {
    DEFAULT_GRAPHICS_SURFACE_BUDGET,
    createGraphicsConfiguration,
    validateGraphicsSurfaceBudget,
    estimateGraphicsSurface,
    fitsGraphicsSurfaceBudget,
    planGraphicsSurface
} from "@patico/renderer";

const configuration = createGraphicsConfiguration();

describe("Graphics surface budget defaults", () => {
    it("defines a 32 MiB RGBA8 surface budget", () => {
        expect(
            DEFAULT_GRAPHICS_SURFACE_BUDGET
        ).toEqual({
            maxPhysicalWidth: 8192,
            maxPhysicalHeight: 8192,
            maxPixels: 8388608
        });

        expect(
            DEFAULT_GRAPHICS_SURFACE_BUDGET.maxPixels * 4
        ).toBe(32 * 1024 * 1024);

        expect(
            Object.isFrozen(
                DEFAULT_GRAPHICS_SURFACE_BUDGET
            )
        ).toBe(true);
    });

    it("accepts the default budget", () => {
        expect(() =>
            validateGraphicsSurfaceBudget(
                DEFAULT_GRAPHICS_SURFACE_BUDGET
            )
        ).not.toThrow();
    });
});

describe("Graphics surface budget validation", () => {
    const invalidValues = [
        0,
        -1,
        1.5,
        NaN,
        Infinity,
        -Infinity,
        Number.MAX_SAFE_INTEGER + 1
    ];

    for (const field of [
        "maxPhysicalWidth",
        "maxPhysicalHeight",
        "maxPixels"
    ] as const) {
        it.each(invalidValues)(
            `rejects ${field}=%s`,
            value => {
                expect(() =>
                    validateGraphicsSurfaceBudget({
                        ...DEFAULT_GRAPHICS_SURFACE_BUDGET,
                        [field]: value
                    })
                ).toThrow(RangeError);
            }
        );
    }

    it("rejects unsafe byte budgets", () => {
        expect(() =>
            validateGraphicsSurfaceBudget({
                ...DEFAULT_GRAPHICS_SURFACE_BUDGET,
                maxPixels: Number.MAX_SAFE_INTEGER
            })
        ).toThrow("Unsafe framebuffer byte budget");
    });
});

describe("Graphics surface estimates", () => {
    it.each([
        [1280, 720, 1, 921600],
        [1920, 1080, 1, 2073600],
        [1920, 1080, 1.5, 4665600],
        [1920, 1080, 2, 8294400],
        [2560, 1440, 2, 14745600],
        [3840, 2160, 1, 8294400],
        [3840, 2160, 2, 33177600],
        [3286, 1080, 1.5, 7984980]
    ])(
        "estimates %s x %s at DPR %s",
        (width, height, resolution, pixels) => {
            const estimate = estimateGraphicsSurface({
                width,
                height,
                resolution
            });

            expect(estimate.physicalWidth).toBe(
                Math.ceil(width * resolution)
            );

            expect(estimate.physicalHeight).toBe(
                Math.ceil(height * resolution)
            );

            expect(estimate.pixels).toBe(pixels);
            expect(estimate.rgba8Bytes).toBe(pixels * 4);
        }
    );

    it("rounds physical dimensions upward", () => {
        expect(
            estimateGraphicsSurface({
                width: 3,
                height: 5,
                resolution: 1.5
            })
        ).toEqual({
            physicalWidth: 5,
            physicalHeight: 8,
            pixels: 40,
            rgba8Bytes: 160
        });
    });

    it("rejects unsafe physical dimensions", () => {
        expect(() =>
            estimateGraphicsSurface({
                width: Number.MAX_SAFE_INTEGER,
                height: 1,
                resolution: 2
            })
        ).toThrow("physicalWidth");
    });

    it("rejects unsafe pixel counts", () => {
        expect(() =>
            estimateGraphicsSurface({
                width: Number.MAX_SAFE_INTEGER,
                height: 2,
                resolution: 1
            })
        ).toThrow("pixels");
    });

    it("rejects unsafe byte counts", () => {
        expect(() =>
            estimateGraphicsSurface({
                width: Number.MAX_SAFE_INTEGER,
                height: 1,
                resolution: 1
            })
        ).toThrow("rgba8Bytes");
    });
});

describe("Graphics surface planning", () => {
    it.each([
        [1280, 720, 1],
        [1920, 1080, 1],
        [1920, 1080, 1.5],
        [1920, 1080, 2],
        [3840, 2160, 1],
        [3286, 1080, 1.5]
    ])(
        "preserves admissible %s x %s at DPR %s",
        (width, height, resolution) => {
            const plan = planGraphicsSurface(
                { width, height, resolution },
                configuration
            );

            expect(plan.viewport).toEqual({
                width,
                height,
                resolution
            });

            expect(plan.resolutionReduced).toBe(false);
        }
    );

    it.each([
        [2560, 1440, 2],
        [3840, 2160, 2],
        [3286, 1080, 2]
    ])(
        "adapts %s x %s at DPR %s",
        (width, height, resolution) => {
            const plan = planGraphicsSurface(
                { width, height, resolution },
                configuration
            );

            expect(plan.viewport.width).toBe(width);
            expect(plan.viewport.height).toBe(height);
            expect(plan.viewport.resolution).toBeGreaterThanOrEqual(1);
            expect(plan.viewport.resolution).toBeLessThan(resolution);

            expect(plan.resolutionReduced).toBe(true);

            expect(
                fitsGraphicsSurfaceBudget(plan.viewport)
            ).toBe(true);

            expect(plan.estimate.rgba8Bytes)
                .toBeLessThanOrEqual(32 * 1024 * 1024);
        }
    );

    it("preserves explicitly requested sub-unit DPR", () => {
        const plan = planGraphicsSurface(
            {
                width: 1920,
                height: 1080,
                resolution: 0.75
            },
            configuration
        );

        expect(plan.viewport.resolution).toBe(0.75);
        expect(plan.resolutionReduced).toBe(false);
    });

    it("applies the configured DPR cap", () => {
        const plan = planGraphicsSurface(
            {
                width: 320,
                height: 180,
                resolution: 4
            },
            configuration
        );

        expect(plan.viewport.resolution).toBe(2);
        expect(plan.requestedResolution).toBe(4);
        expect(plan.resolutionReduced).toBe(true);
    });

    it("rejects surfaces exceeding the minimum DPR budget", () => {
        expect(() =>
            planGraphicsSurface(
                {
                    width: 7680,
                    height: 4320,
                    resolution: 2
                },
                configuration
            )
        ).toThrow("minimum resolution budget");
    });

    it("rejects surfaces exceeding physical width", () => {
        expect(() =>
            planGraphicsSurface(
                {
                    width: 8193,
                    height: 1,
                    resolution: 1
                },
                configuration
            )
        ).toThrow(RangeError);
    });

    it("rejects surfaces exceeding physical height", () => {
        expect(() =>
            planGraphicsSurface(
                {
                    width: 1,
                    height: 8193,
                    resolution: 1
                },
                configuration
            )
        ).toThrow(RangeError);
    });

    it("accepts the exact pixel budget boundary", () => {
        const plan = planGraphicsSurface(
            {
                width: 4096,
                height: 2048,
                resolution: 1
            },
            configuration
        );

        expect(plan.estimate.pixels).toBe(8388608);
    });

    it("supports custom physical limits", () => {
        const plan = planGraphicsSurface(
            {
                width: 1000,
                height: 500,
                resolution: 2
            },
            configuration,
            {
                maxPhysicalWidth: 1500,
                maxPhysicalHeight: 1000,
                maxPixels: 2000000
            }
        );

        expect(plan.viewport.resolution)
            .toBeCloseTo(1.5, 10);

        expect(plan.estimate.physicalWidth)
            .toBeLessThanOrEqual(1500);
    });

    it("preserves inputs and freezes the plan", () => {
        const viewport = Object.freeze({
            width: 2560,
            height: 1440,
            resolution: 2
        });

        const settings = Object.freeze({
            ...configuration
        });

        const plan = planGraphicsSurface(
            viewport,
            settings
        );

        expect(viewport.resolution).toBe(2);
        expect(settings.maxResolution).toBe(2);

        expect(Object.isFrozen(plan)).toBe(true);
        expect(Object.isFrozen(plan.viewport)).toBe(true);
        expect(Object.isFrozen(plan.estimate)).toBe(true);
    });

    it("rejects unsafe dimensions without allocating resources", () => {
        expect(
            fitsGraphicsSurfaceBudget({
                width: Number.MAX_SAFE_INTEGER,
                height: 1,
                resolution: 2
            })
        ).toBe(false);
    });

    it("rejects invalid viewport inputs", () => {
        expect(() =>
            fitsGraphicsSurfaceBudget({
                width: 0,
                height: 100,
                resolution: 1
            })
        ).toThrow(RangeError);
    });
});
