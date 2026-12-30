import {
    describe,
    expect,
    it,
    vi
} from "vitest";

import {
    ViewportController
} from "@patico/platform";

import type {
    ViewportMetricsConsumer,
    ViewportMetricsInput
} from "@patico/platform";

import {
    createGraphicsConfiguration,
    planGraphicsSurface
} from "@patico/renderer";

function input(
    overrides: Partial<ViewportMetricsInput> = {}
): ViewportMetricsInput {
    return {
        coordinateSpace: "logical",
        width: 800,
        height: 600,
        scaleFactor: 2,
        ...overrides
    };
}

function fixture() {
    const apply = vi.fn<ViewportMetricsConsumer>();

    const controller = new ViewportController(apply);

    return {
        apply,
        controller
    };
}

describe("Dynamic viewport controller", () => {
    it("starts without applied metrics", () => {
        const f = fixture();

        expect(f.controller.current).toBeNull();
        expect(f.apply).not.toHaveBeenCalled();
    });

    it("publishes the first successfully applied viewport", () => {
        const f = fixture();

        f.apply.mockImplementationOnce(metrics => {
            expect(f.controller.current).toBeNull();
            expect(Object.isFrozen(metrics)).toBe(true);
        });

        expect(f.controller.update(input()))
            .toBe("applied");

        expect(f.controller.current).toEqual({
            width: 800,
            height: 600,
            resolution: 2
        });

        expect(f.apply).toHaveBeenCalledOnce();

        expect(f.apply.mock.calls[0]?.[0])
            .toBe(f.controller.current);
    });

    it("deduplicates identical normalized requests", () => {
        const f = fixture();

        f.controller.update(input());

        const previous = f.controller.current;

        expect(f.controller.update(input()))
            .toBe("unchanged");

        expect(f.controller.current).toBe(previous);
        expect(f.apply).toHaveBeenCalledOnce();
    });

    it("applies a changed logical width", () => {
        const f = fixture();

        f.controller.update(input());

        expect(f.controller.update(
            input({ width: 900 })
        )).toBe("applied");

        expect(f.controller.current).toEqual({
            width: 900,
            height: 600,
            resolution: 2
        });

        expect(f.apply).toHaveBeenCalledTimes(2);
    });

    it("applies a changed logical height", () => {
        const f = fixture();

        f.controller.update(input());

        expect(f.controller.update(
            input({ height: 700 })
        )).toBe("applied");

        expect(f.controller.current).toEqual({
            width: 800,
            height: 700,
            resolution: 2
        });

        expect(f.apply).toHaveBeenCalledTimes(2);
    });

    it("applies DPI-only changes", () => {
        const f = fixture();

        f.controller.update(input());

        expect(f.controller.update(
            input({ scaleFactor: 1.25 })
        )).toBe("applied");

        expect(f.controller.current).toEqual({
            width: 800,
            height: 600,
            resolution: 1.25
        });

        expect(f.apply).toHaveBeenCalledTimes(2);
    });

    it("deduplicates equivalent native and logical measurements", () => {
        const f = fixture();

        f.controller.update(input());

        expect(f.controller.update(input({
            coordinateSpace: "physical",
            width: 1600,
            height: 1200
        }))).toBe("unchanged");

        expect(f.apply).toHaveBeenCalledOnce();
    });

    it("deduplicates equivalent fractional logical dimensions", () => {
        const f = fixture();

        f.controller.update(input());

        expect(f.controller.update(input({
            width: 800.2,
            height: 600.4
        }))).toBe("unchanged");

        expect(f.apply).toHaveBeenCalledOnce();
    });

    it("preserves the requested DPR without imposing a graphics cap", () => {
        const f = fixture();

        expect(f.controller.update(input({
            scaleFactor: 3
        }))).toBe("applied");

        expect(f.controller.current?.resolution).toBe(3);

        expect(f.apply).toHaveBeenCalledWith({
            width: 800,
            height: 600,
            resolution: 3
        });
    });

    it("does not apply an invalid first request", () => {
        const f = fixture();

        expect(() => {
            f.controller.update(input({ width: 0 }));
        }).toThrow(RangeError);

        expect(f.controller.current).toBeNull();
        expect(f.apply).not.toHaveBeenCalled();

        expect(f.controller.update(input()))
            .toBe("applied");
    });

    it("preserves the current viewport after invalid measurements", () => {
        const f = fixture();

        f.controller.update(input());

        const previous = f.controller.current;

        expect(() => {
            f.controller.update(input({
                scaleFactor: NaN
            }));
        }).toThrow(RangeError);

        expect(f.controller.current).toBe(previous);
        expect(f.apply).toHaveBeenCalledOnce();
    });

    it("allows retry after failure of the first consumer invocation", () => {
        const f = fixture();

        const error = new Error("Initial application failed");

        f.apply.mockImplementationOnce(() => {
            throw error;
        });

        expect(() => {
            f.controller.update(input());
        }).toThrow(error);

        expect(f.controller.current).toBeNull();

        expect(f.controller.update(input()))
            .toBe("applied");

        expect(f.apply).toHaveBeenCalledTimes(2);
    });

    it("preserves previous metrics and permits retry after consumer failure", () => {
        const f = fixture();

        f.controller.update(input());

        const previous = f.controller.current;
        const next = input({ width: 900 });

        const error = new Error("Resize failed");

        f.apply.mockImplementationOnce(() => {
            throw error;
        });

        expect(() => {
            f.controller.update(next);
        }).toThrow(error);

        expect(f.controller.current).toBe(previous);

        expect(f.controller.update(next)).toBe("applied");

        expect(f.controller.current?.width).toBe(900);
        expect(f.apply).toHaveBeenCalledTimes(3);
    });

    it("rejects reentrant updates while an outer update completes", () => {
        const f = fixture();

        f.apply.mockImplementationOnce(() => {
            expect(() => {
                f.controller.update(input({ width: 900 }));
            }).toThrow(
                "Viewport update already in progress"
            );
        });

        expect(f.controller.update(input()))
            .toBe("applied");

        expect(f.controller.current?.width).toBe(800);
        expect(f.apply).toHaveBeenCalledOnce();
    });

    it("recovers when a reentrant failure propagates from the consumer", () => {
        const f = fixture();

        f.apply.mockImplementationOnce(() => {
            f.controller.update(input({ width: 900 }));
        });

        expect(() => {
            f.controller.update(input());
        }).toThrow(
            "Viewport update already in progress"
        );

        expect(f.controller.current).toBeNull();

        expect(f.controller.update(input()))
            .toBe("applied");

        expect(f.apply).toHaveBeenCalledTimes(2);
    });

    it("isolates two independent controller instances", () => {
        const first = fixture();
        const second = fixture();

        first.controller.update(input());

        second.controller.update(input({
            width: 390,
            height: 844,
            scaleFactor: 3
        }));

        expect(first.controller.current).toEqual({
            width: 800,
            height: 600,
            resolution: 2
        });

        expect(second.controller.current).toEqual({
            width: 390,
            height: 844,
            resolution: 3
        });

        expect(first.controller.current)
            .not.toBe(second.controller.current);

        first.controller.update(input({ width: 900 }));

        expect(second.controller.current?.width).toBe(390);
        expect(second.apply).toHaveBeenCalledOnce();
    });

    it("deduplicates 256 repeated requests during 256 viewport changes", () => {
        const f = fixture();

        for (let index = 0; index < 256; index++) {
            const next = input({
                width: 800 + index % 2
            });

            expect(f.controller.update(next))
                .toBe("applied");

            expect(f.controller.update(next))
                .toBe("unchanged");
        }

        expect(f.apply).toHaveBeenCalledTimes(256);

        expect(f.controller.current?.width).toBe(801);
    });

    it("preserves previous immutable snapshots after new updates", () => {
        const f = fixture();

        const requested = {
            coordinateSpace: "logical" as const,
            width: 800,
            height: 600,
            scaleFactor: 2
        };

        f.controller.update(requested);

        const first = f.controller.current!;

        requested.width = 640;
        requested.height = 480;

        f.controller.update(requested);

        const second = f.controller.current!;

        expect(first).not.toBe(second);
        expect(Object.isFrozen(first)).toBe(true);
        expect(Object.isFrozen(second)).toBe(true);

        expect(first.width).toBe(800);
        expect(first.height).toBe(600);

        expect(second.width).toBe(640);
        expect(second.height).toBe(480);

        expect(
            Reflect.set(first, "width", 999)
        ).toBe(false);
    });
});

describe("Dynamic viewport controller graphics compatibility", () => {
    const configuration = createGraphicsConfiguration();

    const budget = Object.freeze({
        maxPhysicalWidth: 1024,
        maxPhysicalHeight: 1024,
        maxPixels: 1048576
    });

    it("delegates effective resolution planning to the renderer", () => {
        const apply = vi.fn<ViewportMetricsConsumer>(metrics => {
            const plan = planGraphicsSurface(
                metrics,
                configuration,
                budget
            );

            expect(plan.viewport.width).toBe(800);
            expect(plan.viewport.height).toBe(600);

            expect(plan.viewport.resolution)
                .toBeCloseTo(1.28, 10);

            expect(plan.estimate.pixels)
                .toBeLessThanOrEqual(budget.maxPixels);
        });

        const controller = new ViewportController(apply);

        expect(controller.update(input())).toBe("applied");

        expect(controller.current?.resolution).toBe(2);

        expect(controller.update(input())).toBe("unchanged");

        expect(apply).toHaveBeenCalledOnce();
    });

    it("retains the accepted request when graphics budgeting rejects the next", () => {
        const apply = vi.fn<ViewportMetricsConsumer>(metrics => {
            planGraphicsSurface(
                metrics,
                configuration,
                budget
            );
        });

        const controller = new ViewportController(apply);

        controller.update(input());

        const previous = controller.current;

        expect(() => {
            controller.update(input({ width: 1025 }));
        }).toThrow(RangeError);

        expect(controller.current).toBe(previous);

        expect(controller.update(input()))
            .toBe("unchanged");

        expect(controller.update(input({
            width: 512,
            height: 384
        }))).toBe("applied");

        expect(controller.current).toEqual({
            width: 512,
            height: 384,
            resolution: 2
        });

        expect(apply).toHaveBeenCalledTimes(3);
    });
});
