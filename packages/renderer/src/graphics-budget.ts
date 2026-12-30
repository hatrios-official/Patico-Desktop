import type {
    GraphicsConfiguration,
    GraphicsViewport
} from "./graphics-contracts";

import {
    normalizeGraphicsViewport,
    validateGraphicsViewport
} from "./graphics-validation";

/**
 * Conservative limits for one RGBA8 drawing surface.
 * These limits do not represent total GPU memory usage.
 */
export interface GraphicsSurfaceBudget {
    readonly maxPhysicalWidth: number;
    readonly maxPhysicalHeight: number;
    readonly maxPixels: number;
}

export interface GraphicsSurfaceEstimate {
    readonly physicalWidth: number;
    readonly physicalHeight: number;
    readonly pixels: number;
    readonly rgba8Bytes: number;
}

export interface GraphicsSurfacePlan {
    readonly viewport: Readonly<GraphicsViewport>;
    readonly estimate: Readonly<GraphicsSurfaceEstimate>;
    readonly requestedResolution: number;
    readonly resolutionReduced: boolean;
}

export const DEFAULT_GRAPHICS_SURFACE_BUDGET:
    Readonly<GraphicsSurfaceBudget> = Object.freeze({
        maxPhysicalWidth: 8192,
        maxPhysicalHeight: 8192,
        maxPixels: 8388608
    });

const RGBA8_BYTES_PER_PIXEL = 4;
const SEARCH_ITERATIONS = 48;

function positiveSafeInteger(
    value: number,
    name: string
): void {
    if (!Number.isSafeInteger(value) || value < 1) {
        throw new RangeError(`${name} is invalid`);
    }
}

export function validateGraphicsSurfaceBudget(
    budget: GraphicsSurfaceBudget
): void {
    positiveSafeInteger(
        budget.maxPhysicalWidth,
        "maxPhysicalWidth"
    );

    positiveSafeInteger(
        budget.maxPhysicalHeight,
        "maxPhysicalHeight"
    );

    positiveSafeInteger(
        budget.maxPixels,
        "maxPixels"
    );

    if (
        budget.maxPixels >
        Math.floor(
            Number.MAX_SAFE_INTEGER / RGBA8_BYTES_PER_PIXEL
        )
    ) {
        throw new RangeError("Unsafe framebuffer byte budget");
    }
}

export function estimateGraphicsSurface(
    viewport: GraphicsViewport
): GraphicsSurfaceEstimate {
    validateGraphicsViewport(viewport);

    const physicalWidth = Math.ceil(
        viewport.width * viewport.resolution
    );

    const physicalHeight = Math.ceil(
        viewport.height * viewport.resolution
    );

    positiveSafeInteger(
        physicalWidth,
        "physicalWidth"
    );

    positiveSafeInteger(
        physicalHeight,
        "physicalHeight"
    );

    const pixels = physicalWidth * physicalHeight;

    positiveSafeInteger(pixels, "pixels");

    const rgba8Bytes =
        pixels * RGBA8_BYTES_PER_PIXEL;

    positiveSafeInteger(
        rgba8Bytes,
        "rgba8Bytes"
    );

    return {
        physicalWidth,
        physicalHeight,
        pixels,
        rgba8Bytes
    };
}

function fitsValidatedBudget(
    viewport: GraphicsViewport,
    budget: GraphicsSurfaceBudget
): boolean {
    const width = Math.ceil(
        viewport.width * viewport.resolution
    );

    const height = Math.ceil(
        viewport.height * viewport.resolution
    );

    return (
        Number.isSafeInteger(width) &&
        Number.isSafeInteger(height) &&
        width >= 1 &&
        height >= 1 &&
        width <= budget.maxPhysicalWidth &&
        height <= budget.maxPhysicalHeight &&
        width <= Math.floor(budget.maxPixels / height)
    );
}

export function fitsGraphicsSurfaceBudget(
    viewport: GraphicsViewport,
    budget: GraphicsSurfaceBudget =
        DEFAULT_GRAPHICS_SURFACE_BUDGET
): boolean {
    validateGraphicsViewport(viewport);
    validateGraphicsSurfaceBudget(budget);

    return fitsValidatedBudget(viewport, budget);
}

export function planGraphicsSurface(
    viewport: GraphicsViewport,
    configuration: GraphicsConfiguration,
    budget: GraphicsSurfaceBudget =
        DEFAULT_GRAPHICS_SURFACE_BUDGET
): GraphicsSurfacePlan {
    validateGraphicsSurfaceBudget(budget);

    const normalized = normalizeGraphicsViewport(
        viewport,
        configuration
    );

    let resolution = normalized.resolution;

    if (!fitsValidatedBudget(normalized, budget)) {
        // Preserve an explicitly requested sub-unit DPR.
        // Otherwise do not adapt below DPR 1.
        let lower = Math.min(1, resolution);
        let upper = resolution;

        if (
            !fitsValidatedBudget(
                {
                    ...normalized,
                    resolution: lower
                },
                budget
            )
        ) {
            throw new RangeError(
                "Graphics surface exceeds minimum resolution budget"
            );
        }

        for (
            let iteration = 0;
            iteration < SEARCH_ITERATIONS;
            iteration++
        ) {
            const middle =
                lower + (upper - lower) / 2;

            if (
                fitsValidatedBudget(
                    {
                        ...normalized,
                        resolution: middle
                    },
                    budget
                )
            ) {
                lower = middle;
            } else {
                upper = middle;
            }
        }

        resolution = lower;
    }

    const plannedViewport = Object.freeze({
        width: normalized.width,
        height: normalized.height,
        resolution
    });

    const estimate = Object.freeze(
        estimateGraphicsSurface(plannedViewport)
    );

    return Object.freeze({
        viewport: plannedViewport,
        estimate,
        requestedResolution: viewport.resolution,
        resolutionReduced:
            resolution < viewport.resolution
    });
}
