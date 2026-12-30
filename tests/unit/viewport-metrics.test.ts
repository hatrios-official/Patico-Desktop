import {
    describe,
    expect,
    it
} from "vitest";

import {
    normalizeViewportMetrics
} from "@patico/platform";

import type {
    ViewportCoordinateSpace,
    ViewportMetrics
} from "@patico/platform";

import {
    createGraphicsConfiguration,
    planGraphicsSurface
} from "@patico/renderer";

import type {
    GraphicsViewport
} from "@patico/renderer";

describe("Platform viewport metrics normalization", () => {
    const validCases: Array<[
        ViewportCoordinateSpace,
        number,
        number,
        number,
        number,
        number
    ]> = [
        ["logical", 1280, 720, 1, 1280, 720],
        ["logical", 1536, 864, 1.25, 1536, 864],
        ["logical", 390, 844, 3, 390, 844],
        ["logical", 800, 600, 0.75, 800, 600],
        ["logical", 800.4, 600.6, 1.5, 800, 601],
        ["logical", 0.2, 0.49, 2, 1, 1],
        ["physical", 1920, 1080, 1.5, 1280, 720],
        ["physical", 1440, 900, 1.25, 1152, 720],
        ["physical", 1001, 751, 1.5, 667, 501],
        ["physical", 750, 450, 0.75, 1000, 600],
        ["physical", 1, 1, 4, 1, 1]
    ];

    it.each(validCases)(
        "normalizes %s viewport %s x %s at scale %s",
        (
            coordinateSpace,
            width,
            height,
            scaleFactor,
            expectedWidth,
            expectedHeight
        ) => {
            const viewport = normalizeViewportMetrics({
                coordinateSpace,
                width,
                height,
                scaleFactor
            });

            expect(viewport).toEqual({
                width: expectedWidth,
                height: expectedHeight,
                resolution: scaleFactor
            });

            expect(Object.isFrozen(viewport)).toBe(true);
        }
    );

    it.each([
        0,
        -1,
        NaN,
        Infinity,
        -Infinity,
        Number.MAX_SAFE_INTEGER + 1
    ])(
        "rejects invalid logical dimension %s",
        value => {
            expect(() => {
                normalizeViewportMetrics({
                    coordinateSpace: "logical",
                    width: value,
                    height: 600,
                    scaleFactor: 1
                });
            }).toThrow(RangeError);

            expect(() => {
                normalizeViewportMetrics({
                    coordinateSpace: "logical",
                    width: 800,
                    height: value,
                    scaleFactor: 1
                });
            }).toThrow(RangeError);
        }
    );

    it.each([
        0,
        -1,
        1.5,
        NaN,
        Infinity,
        Number.MAX_SAFE_INTEGER + 1
    ])(
        "rejects invalid physical dimension %s",
        value => {
            expect(() => {
                normalizeViewportMetrics({
                    coordinateSpace: "physical",
                    width: value,
                    height: 1080,
                    scaleFactor: 1.5
                });
            }).toThrow(
                "Invalid physical viewport dimensions"
            );

            expect(() => {
                normalizeViewportMetrics({
                    coordinateSpace: "physical",
                    width: 1920,
                    height: value,
                    scaleFactor: 1.5
                });
            }).toThrow(
                "Invalid physical viewport dimensions"
            );
        }
    );

    it.each([
        0,
        -1,
        NaN,
        Infinity,
        -Infinity
    ])(
        "rejects invalid scale factor %s",
        scaleFactor => {
            expect(() => {
                normalizeViewportMetrics({
                    coordinateSpace: "logical",
                    width: 800,
                    height: 600,
                    scaleFactor
                });
            }).toThrow(
                "Invalid viewport scale factor"
            );

            expect(() => {
                normalizeViewportMetrics({
                    coordinateSpace: "physical",
                    width: 1920,
                    height: 1080,
                    scaleFactor
                });
            }).toThrow(
                "Invalid viewport scale factor"
            );
        }
    );

    it("rejects nonfinite logical conversion results", () => {
        expect(() => {
            normalizeViewportMetrics({
                coordinateSpace: "physical",
                width: 1920,
                height: 1080,
                scaleFactor: Number.MIN_VALUE
            });
        }).toThrow(RangeError);
    });

    it("rejects unsafe finite logical conversion results", () => {
        expect(() => {
            normalizeViewportMetrics({
                coordinateSpace: "physical",
                width: Number.MAX_SAFE_INTEGER,
                height: 1080,
                scaleFactor: 0.25
            });
        }).toThrow(
            "Unsafe logical viewport width"
        );
    });

    it("rejects unknown coordinate spaces", () => {
        expect(() => {
            normalizeViewportMetrics({
                coordinateSpace:
                    "unknown" as unknown as ViewportCoordinateSpace,
                width: 800,
                height: 600,
                scaleFactor: 1
            });
        }).toThrow(
            "Invalid viewport coordinate space"
        );
    });

    it("publishes independent immutable metrics", () => {
        const input = {
            coordinateSpace: "logical" as const,
            width: 800,
            height: 600,
            scaleFactor: 2
        };

        const first = normalizeViewportMetrics(input);

        input.width = 640;
        input.height = 480;
        input.scaleFactor = 1.25;

        const second = normalizeViewportMetrics(input);

        expect(first).not.toBe(second);

        expect(first).toEqual({
            width: 800,
            height: 600,
            resolution: 2
        });

        expect(second).toEqual({
            width: 640,
            height: 480,
            resolution: 1.25
        });

        expect(Object.isFrozen(first)).toBe(true);
        expect(Object.isFrozen(second)).toBe(true);

        expect(
            Reflect.set(first, "width", 999)
        ).toBe(false);

        expect(input.width).toBe(640);
    });
});

describe("Platform viewport metrics renderer compatibility", () => {
    it("preserves requested DPR until renderer normalization", () => {
        const metrics: ViewportMetrics =
            normalizeViewportMetrics({
                coordinateSpace: "logical",
                width: 800,
                height: 600,
                scaleFactor: 3
            });

        const requested: GraphicsViewport = metrics;

        expect(requested.resolution).toBe(3);

        const plan = planGraphicsSurface(
            requested,
            createGraphicsConfiguration()
        );

        expect(plan.viewport).toEqual({
            width: 800,
            height: 600,
            resolution: 2
        });

        expect(metrics.resolution).toBe(3);
    });

    it("preserves logical dimensions under restricted graphics budgets", () => {
        const metrics = normalizeViewportMetrics({
            coordinateSpace: "physical",
            width: 1600,
            height: 1200,
            scaleFactor: 2
        });

        expect(metrics).toEqual({
            width: 800,
            height: 600,
            resolution: 2
        });

        const plan = planGraphicsSurface(
            metrics,
            createGraphicsConfiguration(),
            {
                maxPhysicalWidth: 1024,
                maxPhysicalHeight: 1024,
                maxPixels: 1048576
            }
        );

        expect(plan.viewport.width).toBe(800);
        expect(plan.viewport.height).toBe(600);

        expect(plan.viewport.resolution)
            .toBeCloseTo(1.28, 10);

        expect(plan.estimate.physicalWidth)
            .toBeLessThanOrEqual(1024);

        expect(plan.estimate.physicalHeight)
            .toBeLessThanOrEqual(1024);

        expect(plan.estimate.pixels)
            .toBeLessThanOrEqual(1048576);

        expect(metrics.resolution).toBe(2);
    });
});
