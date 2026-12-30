/**
 * Coordinate space used by the platform measurement.
 *
 * Logical: CSS or device-independent pixels.
 * Physical: native integer device pixels.
 */
export type ViewportCoordinateSpace =
    | "logical"
    | "physical";

export interface ViewportMetricsInput {
    readonly width: number;
    readonly height: number;
    readonly scaleFactor: number;
    readonly coordinateSpace: ViewportCoordinateSpace;
}

/**
 * Logical viewport and requested device resolution.
 *
 * The renderer owns resolution caps and surface budgets.
 */
export interface ViewportMetrics {
    readonly width: number;
    readonly height: number;
    readonly resolution: number;
}

function logicalDimension(
    value: number,
    name: string
): number {
    if (!Number.isFinite(value) || value <= 0) {
        throw new RangeError(
            `Invalid logical viewport ${name}`
        );
    }

    const rounded = Math.max(
        1,
        Math.round(value)
    );

    if (!Number.isSafeInteger(rounded)) {
        throw new RangeError(
            `Unsafe logical viewport ${name}`
        );
    }

    return rounded;
}

/**
 * Normalizes platform measurements without accessing
 * browser globals, native APIs or graphics resources.
 *
 * Dimensions are rounded to the nearest logical pixel.
 * Positive subpixel dimensions retain a minimum of one.
 * The reported scale factor is preserved without clamping.
 */
export function normalizeViewportMetrics(
    input: ViewportMetricsInput
): Readonly<ViewportMetrics> {
    const {
        width,
        height,
        scaleFactor,
        coordinateSpace
    } = input;

    if (
        !Number.isFinite(scaleFactor) ||
        scaleFactor <= 0
    ) {
        throw new RangeError(
            "Invalid viewport scale factor"
        );
    }

    switch (coordinateSpace) {
        case "logical":
            return Object.freeze({
                width: logicalDimension(width, "width"),
                height: logicalDimension(height, "height"),
                resolution: scaleFactor
            });

        case "physical":
            if (
                !Number.isSafeInteger(width) ||
                width < 1 ||
                !Number.isSafeInteger(height) ||
                height < 1
            ) {
                throw new RangeError(
                    "Invalid physical viewport dimensions"
                );
            }

            return Object.freeze({
                width: logicalDimension(
                    width / scaleFactor,
                    "width"
                ),
                height: logicalDimension(
                    height / scaleFactor,
                    "height"
                ),
                resolution: scaleFactor
            });

        default:
            throw new TypeError(
                "Invalid viewport coordinate space"
            );
    }
}
