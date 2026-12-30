import type {
    PlatformAdapter,
    ScreenGeometry,
    WindowGeometry,
    ViewportMetricsInput
} from "@patico/platform";

import { invoke } from "@tauri-apps/api/core";
import { isNativeDesktop } from "./native-geometry";
import { readNativeScreens } from "./native-geometry";

export class DesktopPlatformAdapter
    implements PlatformAdapter {

    readonly kind = "desktop" as const;

    readonly capabilities = Object.freeze({
        nativeOverlay: isNativeDesktop(),
        windowGeometry: isNativeDesktop(),
        inputPassthrough: isNativeDesktop()
    });

    getViewportMetrics(): ViewportMetricsInput {
        return {
            coordinateSpace: "logical",
            width: window.innerWidth,
            height: window.innerHeight,
            scaleFactor: window.devicePixelRatio ?? 1
        };
    }

    async getScreens():
        Promise<readonly ScreenGeometry[]> {

        try {
            const native = await readNativeScreens();
            if (native !== null) {
                return native;
            }
        } catch (error) {
            // Native geometry must not be replaced by fabricated monitor bounds.
            console.warn("[Patico Desktop] Native monitors unavailable", error);
            return [];
        }

        const metrics = this.getViewportMetrics();

        const bounds = {
            x: 0,
            y: 0,
            width: metrics.width,
            height: metrics.height
        };

        return [{
            id: "desktop-preview-viewport",
            bounds,
            workArea: bounds,
            scaleFactor: metrics.scaleFactor
        }];
    }

    async getWindows():
        Promise<readonly WindowGeometry[]> {

        if (!isNativeDesktop()) return [];
        const rows = await invoke<unknown>("read_desktop_windows");
        if (!Array.isArray(rows) || rows.length > 512) throw new RangeError("Invalid window inventory");
        const ids = new Set<string>();
        return rows.map((row: unknown): WindowGeometry => {
            if (!Array.isArray(row) || row.length !== 6) throw new RangeError("Invalid window row");
            const [id,x,y,width,height,focused] = row;
            if (typeof id !== "string" || ids.has(id) || ![x,y,width,height,x+width,y+height].every(Number.isSafeInteger) || width <= 0 || height <= 0 || typeof focused !== "boolean") throw new RangeError("Invalid window geometry");
            ids.add(id);
            return Object.freeze({id,bounds:Object.freeze({x,y,width,height}),visible:true,focused});
        });
    }
}
