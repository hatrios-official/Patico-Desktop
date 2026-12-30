import {
    describe,
    expect,
    it,
    vi
} from "vitest";

import {
    createGraphicsConfiguration,
    resizeCanvasSurface
} from "@patico/renderer";

import type {
    RenderSurface
} from "@patico/renderer";

import {
    ViewportController
} from "@patico/platform";

function fixture(
    initialWidth = 1,
    initialHeight = 1
) {
    let width = initialWidth;
    let height = initialHeight;

    const writeWidth = vi.fn();
    const writeHeight = vi.fn();

    const canvas = {
        get width() {
            return width;
        },
        set width(value: number) {
            writeWidth(value);
            width = value;
        },
        get height() {
            return height;
        },
        set height(value: number) {
            writeHeight(value);
            height = value;
        }
    };

    const context = {
        setTransform: vi.fn(),
        imageSmoothingEnabled: true
    };

    const surface = {
        canvas,
        context
    } as unknown as RenderSurface;

    return {
        surface,
        canvas,
        context,
        writeWidth,
        writeHeight
    };
}

describe("Canvas viewport surface budgeting", () => {
    it("applies logical dimensions at DPR one", () => {
        const f = fixture();

        const plan = resizeCanvasSurface(f.surface, {
            width: 800,
            height: 600,
            resolution: 1
        });

        expect(f.canvas.width).toBe(800);
        expect(f.canvas.height).toBe(600);

        expect(plan.viewport.resolution).toBe(1);

        expect(f.context.setTransform)
            .toHaveBeenCalledExactlyOnceWith(
                1, 0, 0, 1, 0, 0
            );

        expect(f.context.imageSmoothingEnabled).toBe(false);
    });

    it("preserves the renderer DPR cap", () => {
        const f = fixture();

        const plan = resizeCanvasSurface(f.surface, {
            width: 390,
            height: 844,
            resolution: 3
        });

        expect(plan.requestedResolution).toBe(3);
        expect(plan.viewport.resolution).toBe(2);

        expect(f.canvas.width).toBe(780);
        expect(f.canvas.height).toBe(1688);
    });

    it("uses integer backing dimensions at fractional DPR", () => {
        const f = fixture();

        resizeCanvasSurface(f.surface, {
            width: 801,
            height: 601,
            resolution: 1.25
        });

        expect(f.canvas.width).toBe(1002);
        expect(f.canvas.height).toBe(752);

        expect(f.context.setTransform)
            .toHaveBeenCalledExactlyOnceWith(
                1002 / 801,
                0,
                0,
                752 / 601,
                0,
                0
            );
    });

    it("reduces high-DPR 4K allocations to the global budget", () => {
        const f = fixture();

        const plan = resizeCanvasSurface(f.surface, {
            width: 3840,
            height: 2160,
            resolution: 2
        });

        expect(plan.viewport.width).toBe(3840);
        expect(plan.viewport.height).toBe(2160);

        expect(plan.viewport.resolution)
            .toBeLessThan(2);

        expect(f.canvas.width * f.canvas.height)
            .toBeLessThanOrEqual(8388608);

        expect(f.canvas.width)
            .toBe(plan.estimate.physicalWidth);

        expect(f.canvas.height)
            .toBe(plan.estimate.physicalHeight);
    });

    it("rejects infeasible dimensions before changing the canvas", () => {
        const f = fixture(800, 600);

        expect(() => {
            resizeCanvasSurface(f.surface, {
                width: 7680,
                height: 4320,
                resolution: 1
            });
        }).toThrow(RangeError);

        expect(f.canvas.width).toBe(800);
        expect(f.canvas.height).toBe(600);

        expect(f.writeWidth).not.toHaveBeenCalled();
        expect(f.writeHeight).not.toHaveBeenCalled();

        expect(f.context.setTransform)
            .not.toHaveBeenCalled();
    });

    it("avoids rewriting unchanged backing dimensions", () => {
        const f = fixture(800, 600);

        resizeCanvasSurface(f.surface, {
            width: 800,
            height: 600,
            resolution: 1
        });

        expect(f.writeWidth).not.toHaveBeenCalled();
        expect(f.writeHeight).not.toHaveBeenCalled();

        expect(f.context.imageSmoothingEnabled).toBe(false);
    });

    it("changes width without unnecessarily rewriting height", () => {
        const f = fixture(800, 600);

        resizeCanvasSurface(f.surface, {
            width: 1024,
            height: 600,
            resolution: 1
        });

        expect(f.writeWidth)
            .toHaveBeenCalledExactlyOnceWith(1024);

        expect(f.writeHeight).not.toHaveBeenCalled();
    });

    it("changes height without unnecessarily rewriting width", () => {
        const f = fixture(800, 600);

        resizeCanvasSurface(f.surface, {
            width: 800,
            height: 768,
            resolution: 1
        });

        expect(f.writeWidth).not.toHaveBeenCalled();

        expect(f.writeHeight)
            .toHaveBeenCalledExactlyOnceWith(768);
    });

    it("supports equivalent backing allocations after DPR changes", () => {
        const f = fixture();

        const controller = new ViewportController(metrics => {
            resizeCanvasSurface(f.surface, metrics);
        });

        const initial = {
            coordinateSpace: "logical" as const,
            width: 800,
            height: 600,
            scaleFactor: 3
        };

        expect(controller.update(initial)).toBe("applied");

        expect(controller.update(initial)).toBe("unchanged");

        expect(controller.update({
            ...initial,
            scaleFactor: 4
        })).toBe("applied");

        expect(controller.current?.resolution).toBe(4);

        expect(f.canvas.width).toBe(1600);
        expect(f.canvas.height).toBe(1200);

        expect(f.writeWidth).toHaveBeenCalledOnce();
        expect(f.writeHeight).toHaveBeenCalledOnce();
    });

    it("supports explicit renderer configuration limits", () => {
        const f = fixture();

        const plan = resizeCanvasSurface(
            f.surface,
            {
                width: 800,
                height: 600,
                resolution: 3
            },
            createGraphicsConfiguration({
                preferredBackend: "canvas2d",
                maxResolution: 1
            })
        );

        expect(plan.viewport.resolution).toBe(1);

        expect(f.canvas.width).toBe(800);
        expect(f.canvas.height).toBe(600);
    });
});
