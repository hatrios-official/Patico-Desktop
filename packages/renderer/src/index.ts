export interface RenderSurface {
    readonly canvas: HTMLCanvasElement;
    readonly context: CanvasRenderingContext2D;
}

export function createRenderSurface(
    width: number,
    height: number
): RenderSurface {
    if (
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width < 1 ||
        height < 1
    ) {
        throw new RangeError("Invalid surface dimensions");
    }

    const canvas = document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;

    canvas.style.background = "transparent";
    canvas.style.imageRendering = "pixelated";
    canvas.style.pointerEvents = "none";

    const context = canvas.getContext("2d", {
        alpha: true
    });

    if (context === null) {
        throw new Error("Canvas context unavailable");
    }

    context.imageSmoothingEnabled = false;

    return {
        canvas,
        context
    };
}

export function clearSurface(
    surface: RenderSurface
): void {
    surface.context.clearRect(
        0,
        0,
        surface.canvas.width,
        surface.canvas.height
    );
}

export * from "./graphics-contracts";
export * from "./graphics-validation";
export * from "./graphics-lifecycle";

export * from "./pixi-application";

export * from "./pixi-graphics-renderer";

export * from "./graphics-budget";
export * from "./graphics-device-limits";
export * from "./canvas-viewport";
