import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import {
    clearSurface,
    createRenderSurface,
} from "@patico/renderer";

function installCanvasMock(
    contextAvailable = true,
) {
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
        getContext: vi.fn(
            () => contextAvailable ? context : null,
        ),
    };

    const createElement = vi.fn(() => canvas);

    vi.stubGlobal("document", {
        createElement,
    });

    return {
        canvas,
        context,
        createElement,
    };
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("Renderer: surface creation", () => {
    it("creates a canvas element", () => {
        const mock = installCanvasMock();

        createRenderSurface(320, 240);

        expect(mock.createElement)
            .toHaveBeenCalledExactlyOnceWith("canvas");
    });

    it("returns the created canvas", () => {
        const mock = installCanvasMock();

        const surface = createRenderSurface(320, 240);

        expect(surface.canvas).toBe(mock.canvas);
    });

    it("returns the rendering context", () => {
        const mock = installCanvasMock();

        const surface = createRenderSurface(320, 240);

        expect(surface.context).toBe(mock.context);
    });

    it("preserves requested dimensions", () => {
        const mock = installCanvasMock();

        createRenderSurface(1920, 1080);

        expect(mock.canvas.width).toBe(1920);
        expect(mock.canvas.height).toBe(1080);
    });

    it("supports the minimum positive surface", () => {
        const mock = installCanvasMock();

        createRenderSurface(1, 1);

        expect(mock.canvas.width).toBe(1);
        expect(mock.canvas.height).toBe(1);
    });
});

describe("Renderer: transparency and pixel art", () => {
    it("requests a transparent 2D context", () => {
        const mock = installCanvasMock();

        createRenderSurface(320, 240);

        expect(mock.canvas.getContext)
            .toHaveBeenCalledWith(
                "2d",
                expect.objectContaining({
                    alpha: true,
                }),
            );
    });

    it("configures a transparent canvas background", () => {
        const mock = installCanvasMock();

        createRenderSurface(320, 240);

        expect([
            mock.canvas.style.background,
            mock.canvas.style.backgroundColor,
        ]).toContain("transparent");
    });

    it("configures pixelated image rendering", () => {
        const mock = installCanvasMock();

        createRenderSurface(320, 240);

        expect(
            mock.canvas.style.imageRendering,
        ).toBe("pixelated");
    });

    it("disables image smoothing", () => {
        const mock = installCanvasMock();

        createRenderSurface(320, 240);

        expect(
            mock.context.imageSmoothingEnabled,
        ).toBe(false);
    });

    it("does not intercept CSS pointer events", () => {
        const mock = installCanvasMock();

        createRenderSurface(320, 240);

        expect(
            mock.canvas.style.pointerEvents,
        ).toBe("none");
    });
});

describe("Renderer: invalid dimensions", () => {
    const invalidDimensions: readonly number[] = [
        0,
        -1,
        -100,
        0.5,
        100.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
    ];

    it.each(invalidDimensions)(
        "rejects invalid width %s",
        (width) => {
            installCanvasMock();

            expect(
                () => createRenderSurface(width, 100),
            ).toThrow();
        },
    );

    it.each(invalidDimensions)(
        "rejects invalid height %s",
        (height) => {
            installCanvasMock();

            expect(
                () => createRenderSurface(100, height),
            ).toThrow();
        },
    );

    it("rejects an unavailable 2D context", () => {
        installCanvasMock(false);

        expect(
            () => createRenderSurface(320, 240),
        ).toThrow();
    });
});

describe("Renderer: display resolutions", () => {
    it.each([
        [320, 240],
        [720, 1280],
        [1280, 720],
        [1366, 768],
        [1920, 1080],
        [2560, 1440],
        [3840, 2160],
        [7680, 4320],
    ])(
        "configures a %i x %i surface",
        (width, height) => {
            const mock = installCanvasMock();

            createRenderSurface(width, height);

            expect(mock.canvas.width).toBe(width);
            expect(mock.canvas.height).toBe(height);

            expect(
                mock.context.imageSmoothingEnabled,
            ).toBe(false);
        },
    );
});

describe("Renderer: frame clearing", () => {
    it("clears the complete rendering surface", () => {
        const mock = installCanvasMock();

        const surface = createRenderSurface(1920, 1080);

        clearSurface(surface);

        expect(mock.context.clearRect)
            .toHaveBeenCalledExactlyOnceWith(
                0,
                0,
                1920,
                1080,
            );
    });

    it("clears using current canvas dimensions", () => {
        const mock = installCanvasMock();

        const surface = createRenderSurface(320, 240);

        mock.canvas.width = 1280;
        mock.canvas.height = 720;

        clearSurface(surface);

        expect(mock.context.clearRect)
            .toHaveBeenCalledExactlyOnceWith(
                0,
                0,
                1280,
                720,
            );
    });

    it("does not change canvas dimensions", () => {
        const mock = installCanvasMock();

        const surface = createRenderSurface(640, 480);

        clearSurface(surface);

        expect(mock.canvas.width).toBe(640);
        expect(mock.canvas.height).toBe(480);
    });

    it("preserves pixel art configuration", () => {
        const mock = installCanvasMock();

        const surface = createRenderSurface(640, 480);

        clearSurface(surface);

        expect(
            mock.context.imageSmoothingEnabled,
        ).toBe(false);

        expect(
            mock.canvas.style.imageRendering,
        ).toBe("pixelated");
    });

    it("supports 36000 consecutive clear operations", () => {
        const mock = installCanvasMock();

        const surface = createRenderSurface(1920, 1080);

        for (let index = 0; index < 36000; index++) {
            clearSurface(surface);
        }

        expect(mock.context.clearRect)
            .toHaveBeenCalledTimes(36000);

        expect(mock.context.clearRect)
            .toHaveBeenLastCalledWith(
                0,
                0,
                1920,
                1080,
            );
    });
});

describe("Renderer: independent surfaces", () => {
    it("creates independent rendering surfaces", () => {
        installCanvasMock();

        const first = createRenderSurface(320, 240);

        installCanvasMock();

        const second = createRenderSurface(640, 480);

        expect(first).not.toBe(second);
        expect(first.canvas).not.toBe(second.canvas);
        expect(first.context).not.toBe(second.context);
    });

    it("preserves dimensions of previous surfaces", () => {
        installCanvasMock();

        const first = createRenderSurface(320, 240);

        installCanvasMock();

        createRenderSurface(1920, 1080);

        expect(first.canvas.width).toBe(320);
        expect(first.canvas.height).toBe(240);
    });

    it("clears only the selected surface", () => {
        const firstMock = installCanvasMock();

        const first = createRenderSurface(320, 240);

        const secondMock = installCanvasMock();

        createRenderSurface(640, 480);

        clearSurface(first);

        expect(firstMock.context.clearRect)
            .toHaveBeenCalledTimes(1);

        expect(secondMock.context.clearRect)
            .not.toHaveBeenCalled();
    });
});
