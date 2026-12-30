import {
    normalizeViewportMetrics
} from "./viewport-metrics";

import type {
    ViewportMetrics,
    ViewportMetricsInput
} from "./viewport-metrics";

export type ViewportUpdateResult =
    | "applied"
    | "unchanged";

/**
 * Synchronous application boundary.
 *
 * The consumer owns graphics allocation and resolution
 * budgeting. It must throw if the update cannot be applied.
 */
export type ViewportMetricsConsumer = (
    metrics: Readonly<ViewportMetrics>
) => void;

/**
 * Coordinates normalized viewport updates.
 *
 * Does not acquire platform listeners or graphics resources.
 * Current represents the last successfully applied requested
 * metrics, not the effective resolution of the graphics backend.
 */
export class ViewportController {
    private currentMetrics:
        Readonly<ViewportMetrics> | null = null;

    private updating = false;

    constructor(
        private readonly apply: ViewportMetricsConsumer
    ) {}

    get current(): Readonly<ViewportMetrics> | null {
        return this.currentMetrics;
    }

    update(
        input: ViewportMetricsInput
    ): ViewportUpdateResult {
        if (this.updating) {
            throw new Error(
                "Viewport update already in progress"
            );
        }

        this.updating = true;

        try {
            const next = normalizeViewportMetrics(input);

            const previous = this.currentMetrics;

            if (
                previous !== null &&
                previous.width === next.width &&
                previous.height === next.height &&
                previous.resolution === next.resolution
            ) {
                return "unchanged";
            }

            // Publish only after successful application.
            this.apply(next);

            this.currentMetrics = next;

            return "applied";
        } finally {
            this.updating = false;
        }
    }
}
