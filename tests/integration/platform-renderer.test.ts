import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import {
    containsPoint,
    type Rectangle,
    type ScreenGeometry,
} from "@patico/platform";

import {
    createRenderSurface,
    clearSurface,
} from "@patico/renderer";

function installCanvasMock() {
    const context = {
        imageSmoothingEnabled: true,
        clearRect: vi.fn(),
    };

    const canvas = {
        width: 0,
        height: 0,
        style: {
            background: "",
            backgroundColor: "",
            imageRendering: "",
            pointerEvents: "",
        },
        getContext: vi.fn(() => context),
    };

    vi.stubGlobal("document", {
        createElement: vi.fn(() => canvas),
    });

    return { canvas, context };
}

function screen(
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    reservedBottom = 0,
    scaleFactor = 1,
): ScreenGeometry {
    return {
        id,
        bounds: { x, y, width, height },
        workArea: {
            x,
            y,
            width,
            height: height - reservedBottom,
        },
        scaleFactor,
    };
}

function toLocal(
    rectangle: Rectangle,
    x: number,
    y: number,
) {
    return {
        x: x - rectangle.x,
        y: y - rectangle.y,
    };
}

const primary = screen(
    "display-2", 0, 0, 1280, 720, 48,
);

const secondary = screen(
    "display-1", 1920, 0, 1366, 768,
);

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("Integration: display surfaces", () => {
    it.each([
        [320, 240],
        [390, 844],
        [720, 1280],
        [1280, 720],
        [1366, 768],
        [1920, 1080],
        [2560, 1440],
        [3840, 2160],
        [7680, 4320],
    ])(
        "matches display geometry at %i x %i",
        (width, height) => {
            const geometry = screen(
                "display", 0, 0, width, height,
            );

            const mock = installCanvasMock();

            const surface = createRenderSurface(
                geometry.bounds.width,
                geometry.bounds.height,
            );

            expect(surface.canvas.width).toBe(width);
            expect(surface.canvas.height).toBe(height);

            expect(containsPoint(
                geometry.bounds,
                width - 1,
                height - 1,
            )).toBe(true);

            expect(containsPoint(
                geometry.bounds, width, height,
            )).toBe(false);

            clearSurface(surface);

            expect(mock.context.clearRect)
                .toHaveBeenCalledExactlyOnceWith(
                    0, 0, width, height,
                );
        },
    );
});

describe("Integration: observed monitor layout", () => {
    it("creates a surface for the primary display", () => {
        installCanvasMock();

        const surface = createRenderSurface(
            primary.bounds.width,
            primary.bounds.height,
        );

        expect(surface.canvas.width).toBe(1280);
        expect(surface.canvas.height).toBe(720);
    });

    it("creates a surface for the secondary display", () => {
        installCanvasMock();

        const surface = createRenderSurface(
            secondary.bounds.width,
            secondary.bounds.height,
        );

        expect(surface.canvas.width).toBe(1366);
        expect(surface.canvas.height).toBe(768);
    });

    it("preserves the reported desktop discontinuity", () => {
        const gap = secondary.bounds.x -
            (primary.bounds.x + primary.bounds.width);

        expect(gap).toBe(640);
    });

    it.each([1280, 1500, 1919])(
        "rejects points in the reported gap at x=%i",
        (x) => {
            expect(containsPoint(
                primary.bounds, x, 100,
            )).toBe(false);

            expect(containsPoint(
                secondary.bounds, x, 100,
            )).toBe(false);
        },
    );

    it("distinguishes the reserved taskbar area", () => {
        expect(containsPoint(
            primary.bounds, 100, 700,
        )).toBe(true);

        expect(containsPoint(
            primary.workArea, 100, 700,
        )).toBe(false);
    });

    it("supports an independent work-area surface", () => {
        const mock = installCanvasMock();

        const surface = createRenderSurface(
            primary.workArea.width,
            primary.workArea.height,
        );

        clearSurface(surface);

        expect(mock.context.clearRect)
            .toHaveBeenCalledExactlyOnceWith(
                0, 0, 1280, 672,
            );
    });
});

describe("Integration: coordinate projection", () => {
    it.each([
        [0, 0],
        [-1920, 0],
        [1920, 0],
        [0, -1080],
        [-1920, -1080],
        [1920, 1080],
    ])(
        "projects global coordinates from (%i, %i)",
        (x, y) => {
            const geometry = screen(
                "projection", x, y, 1920, 1080,
            );

            installCanvasMock();

            const surface = createRenderSurface(
                geometry.bounds.width,
                geometry.bounds.height,
            );

            const globalX = x + 100;
            const globalY = y + 200;

            expect(containsPoint(
                geometry.bounds, globalX, globalY,
            )).toBe(true);

            const local = toLocal(
                geometry.bounds, globalX, globalY,
            );

            expect(local).toEqual({
                x: 100, y: 200,
            });

            expect(containsPoint({
                x: 0,
                y: 0,
                width: surface.canvas.width,
                height: surface.canvas.height,
            }, local.x, local.y)).toBe(true);
        },
    );

    it("projects the last visible pixel correctly", () => {
        const local = toLocal(
            secondary.bounds, 3285, 767,
        );

        expect(local).toEqual({
            x: 1365, y: 767,
        });

        expect(containsPoint(
            secondary.bounds, 3286, 767,
        )).toBe(false);
    });
});

describe("Integration: reference scaling policy", () => {
    it.each([
        1,
        1.25,
        1.5,
        1.75,
        2,
        2.5,
        3,
    ])(
        "supports reference backing dimensions at DPR %s",
        (ratio) => {
            const geometry = screen(
                "scaled", 0, 0, 1280, 720, 0, ratio,
            );

            // Reference policy matching the current app.
            const effectiveRatio = Math.min(
                2, geometry.scaleFactor,
            );

            const width = Math.round(
                geometry.bounds.width * effectiveRatio,
            );

            const height = Math.round(
                geometry.bounds.height * effectiveRatio,
            );

            const mock = installCanvasMock();

            const surface = createRenderSurface(
                width, height,
            );

            expect(surface.canvas.width).toBe(width);
            expect(surface.canvas.height).toBe(height);

            expect(mock.context.imageSmoothingEnabled)
                .toBe(false);

            expect(mock.canvas.style.imageRendering)
                .toBe("pixelated");

            clearSurface(surface);

            expect(mock.context.clearRect)
                .toHaveBeenCalledExactlyOnceWith(
                    0, 0, width, height,
                );
        },
    );
});

describe("Integration: transparent independent surfaces", () => {
    it("preserves transparency across two displays", () => {
        const firstMock = installCanvasMock();

        createRenderSurface(
            primary.bounds.width,
            primary.bounds.height,
        );

        const secondMock = installCanvasMock();

        createRenderSurface(
            secondary.bounds.width,
            secondary.bounds.height,
        );

        for (const mock of [firstMock, secondMock]) {
            expect([
                mock.canvas.style.background,
                mock.canvas.style.backgroundColor,
            ]).toContain("transparent");

            expect(mock.canvas.getContext)
                .toHaveBeenCalledWith(
                    "2d",
                    expect.objectContaining({
                        alpha: true,
                    }),
                );

            expect(mock.canvas.style.pointerEvents)
                .toBe("none");
        }
    });

    it("clears each monitor independently", () => {
        const firstMock = installCanvasMock();

        const first = createRenderSurface(1280, 720);

        const secondMock = installCanvasMock();

        const second = createRenderSurface(1366, 768);

        clearSurface(first);

        expect(secondMock.context.clearRect)
            .not.toHaveBeenCalled();

        clearSurface(second);

        expect(firstMock.context.clearRect)
            .toHaveBeenCalledExactlyOnceWith(
                0, 0, 1280, 720,
            );

        expect(secondMock.context.clearRect)
            .toHaveBeenCalledExactlyOnceWith(
                0, 0, 1366, 768,
            );
    });

    it("preserves geometry during surface operations", () => {
        const original = structuredClone(primary);

        installCanvasMock();

        const surface = createRenderSurface(
            primary.bounds.width,
            primary.bounds.height,
        );

        clearSurface(surface);

        expect(primary).toEqual(original);
    });

    it("maintains isolation over 36000 cycles", () => {
        const firstMock = installCanvasMock();

        const first = createRenderSurface(1280, 720);

        const secondMock = installCanvasMock();

        const second = createRenderSurface(1366, 768);

        for (let index = 0; index < 36000; index++) {
            clearSurface(first);
            clearSurface(second);
        }

        expect(firstMock.context.clearRect)
            .toHaveBeenCalledTimes(36000);

        expect(secondMock.context.clearRect)
            .toHaveBeenCalledTimes(36000);

        expect(firstMock.context.clearRect)
            .toHaveBeenLastCalledWith(
                0, 0, 1280, 720,
            );

        expect(secondMock.context.clearRect)
            .toHaveBeenLastCalledWith(
                0, 0, 1366, 768,
            );

        expect(firstMock.context.imageSmoothingEnabled)
            .toBe(false);

        expect(secondMock.context.imageSmoothingEnabled)
            .toBe(false);
    });
});
