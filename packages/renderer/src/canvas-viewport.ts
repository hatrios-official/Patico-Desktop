import type { RenderSurface } from "./index";

import type {
    GraphicsConfiguration,
    GraphicsViewport
} from "./graphics-contracts";

import {
    createGraphicsConfiguration
} from "./graphics-contracts";

import {
    planGraphicsSurface
} from "./graphics-budget";

import type {
    GraphicsSurfacePlan
} from "./graphics-budget";

/**
 * Applies the shared preventive surface budget to Canvas 2D.
 *
 * This uses the global application budget, not WebGL-specific
 * capabilities, which are unavailable for this rendering surface.
 */
export function resizeCanvasSurface(
    surface: RenderSurface,
    requested: GraphicsViewport,
    configuration: GraphicsConfiguration =
        createGraphicsConfiguration({
            preferredBackend: "canvas2d"
        })
): GraphicsSurfacePlan {
    const plan = planGraphicsSurface(
        requested,
        configuration
    );

    const { canvas, context } = surface;

    const {
        physicalWidth,
        physicalHeight
    } = plan.estimate;

    // Assigning a canvas dimension resets its rendering state.
    // Avoid unnecessary backing-store reallocations.
    if (canvas.width !== physicalWidth) {
        canvas.width = physicalWidth;
    }

    if (canvas.height !== physicalHeight) {
        canvas.height = physicalHeight;
    }

    // Use actual integer backing dimensions so logical coordinates
    // continue to cover the complete rendering surface.
    const scaleX = physicalWidth / plan.viewport.width;
    const scaleY = physicalHeight / plan.viewport.height;

    context.setTransform(
        scaleX, 0, 0, scaleY, 0, 0
    );

    context.imageSmoothingEnabled = false;

    return plan;
}
