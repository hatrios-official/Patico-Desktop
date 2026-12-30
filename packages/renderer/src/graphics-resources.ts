import type { Application } from "pixi.js";

import type {
    GraphicsSurfaceBudget
} from "./graphics-budget";

import type {
    GraphicsConfiguration
} from "./graphics-contracts";

/**
 * Complete resources required by an operational renderer.
 * Partial initialization is owned by the coordinator.
 */
export interface GraphicsResources {
    readonly application: Application;
    readonly configuration: GraphicsConfiguration;
    readonly deviceBudget: Readonly<GraphicsSurfaceBudget>;
}

export function requireGraphicsResources(
    resources: GraphicsResources | null
): GraphicsResources {
    if (resources === null) {
        throw new Error(
            "Graphics resources unavailable"
        );
    }

    return resources;
}
