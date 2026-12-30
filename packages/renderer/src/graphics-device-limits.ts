import {
    DEFAULT_GRAPHICS_SURFACE_BUDGET,
    validateGraphicsSurfaceBudget
} from "./graphics-budget";

import type {
    GraphicsSurfaceBudget
} from "./graphics-budget";

/**
 * Minimal WebGL capability query contract.
 * Compatible with WebGL 1 and WebGL 2 contexts.
 */
export interface WebGLCapabilitySource {
    readonly MAX_TEXTURE_SIZE: number;
    readonly MAX_RENDERBUFFER_SIZE: number;
    readonly MAX_VIEWPORT_DIMS: number;

    getParameter(parameter: number): unknown;
}

export interface GraphicsDeviceLimits {
    readonly maxTextureSize: number;
    readonly maxRenderbufferSize: number;
    readonly maxViewportWidth: number;
    readonly maxViewportHeight: number;
}

function positiveLimit(
    value: unknown,
    name: string
): number {
    if (
        typeof value !== "number" ||
        !Number.isSafeInteger(value) ||
        value < 1
    ) {
        throw new RangeError(
            `Invalid WebGL limit: ${name}`
        );
    }

    return value;
}

/**
 * Queries device capabilities without allocating
 * textures or additional renderbuffers.
 */
export function readWebGLDeviceLimits(
    gl: WebGLCapabilitySource
): Readonly<GraphicsDeviceLimits> {
    const maxTextureSize = positiveLimit(
        gl.getParameter(gl.MAX_TEXTURE_SIZE),
        "MAX_TEXTURE_SIZE"
    );

    const maxRenderbufferSize = positiveLimit(
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
        "MAX_RENDERBUFFER_SIZE"
    );

    const dimensions = gl.getParameter(
        gl.MAX_VIEWPORT_DIMS
    );

    if (
        !(dimensions instanceof Int32Array) ||
        dimensions.length !== 2
    ) {
        throw new RangeError(
            "Invalid WebGL limit: MAX_VIEWPORT_DIMS"
        );
    }

    const maxViewportWidth = positiveLimit(
        dimensions[0],
        "MAX_VIEWPORT_DIMS width"
    );

    const maxViewportHeight = positiveLimit(
        dimensions[1],
        "MAX_VIEWPORT_DIMS height"
    );

    return Object.freeze({
        maxTextureSize,
        maxRenderbufferSize,
        maxViewportWidth,
        maxViewportHeight
    });
}

/**
 * Conservatively intersects device capabilities
 * with the application surface budget.
 *
 * Does not estimate total GPU memory consumption.
 */
export function deriveGraphicsDeviceBudget(
    limits: GraphicsDeviceLimits,
    budget: GraphicsSurfaceBudget =
        DEFAULT_GRAPHICS_SURFACE_BUDGET
): Readonly<GraphicsSurfaceBudget> {
    validateGraphicsSurfaceBudget(budget);

    const texture = positiveLimit(
        limits.maxTextureSize,
        "maxTextureSize"
    );

    const renderbuffer = positiveLimit(
        limits.maxRenderbufferSize,
        "maxRenderbufferSize"
    );

    const viewportWidth = positiveLimit(
        limits.maxViewportWidth,
        "maxViewportWidth"
    );

    const viewportHeight = positiveLimit(
        limits.maxViewportHeight,
        "maxViewportHeight"
    );

    const maxPhysicalWidth = Math.min(
        budget.maxPhysicalWidth,
        texture,
        renderbuffer,
        viewportWidth
    );

    const maxPhysicalHeight = Math.min(
        budget.maxPhysicalHeight,
        texture,
        renderbuffer,
        viewportHeight
    );

    // Avoid unsafe multiplication when device limits
    // are larger than the configured pixel budget.
    const maxPixels =
        maxPhysicalWidth >
            Math.floor(
                budget.maxPixels / maxPhysicalHeight
            )
            ? budget.maxPixels
            : maxPhysicalWidth * maxPhysicalHeight;

    return Object.freeze({
        maxPhysicalWidth,
        maxPhysicalHeight,
        maxPixels
    });
}
