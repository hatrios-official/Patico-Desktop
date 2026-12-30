import type {
    PlatformAdapter,
    ScreenGeometry,
    WindowGeometry,
    ViewportMetricsInput
} from "@patico/platform";

export class WebPlatformAdapter
    implements PlatformAdapter {

    readonly kind = "web" as const;

    readonly capabilities = Object.freeze({
        nativeOverlay: false,
        windowGeometry: false,
        inputPassthrough: false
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

        const metrics = this.getViewportMetrics();

        const bounds = {
            x: 0,
            y: 0,
            width: metrics.width,
            height: metrics.height
        };

        return [{
            id: "web-viewport",
            bounds,
            workArea: bounds,
            scaleFactor: metrics.scaleFactor
        }];
    }

    async getWindows():
        Promise<readonly WindowGeometry[]> {

        return [];
    }
}
