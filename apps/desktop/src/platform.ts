import type {
    PlatformAdapter,
    ScreenGeometry,
    WindowGeometry
} from "@patico/platform";

export class DesktopPlatformAdapter
    implements PlatformAdapter {

    readonly kind = "desktop" as const;

    readonly capabilities = Object.freeze({
        nativeOverlay: false,
        windowGeometry: false,
        inputPassthrough: false
    });

    async getScreens():
        Promise<readonly ScreenGeometry[]> {

        const bounds = {
            x: 0,
            y: 0,
            width: window.innerWidth,
            height: window.innerHeight
        };

        return [{
            id: "desktop-preview-viewport",
            bounds,
            workArea: bounds,
            scaleFactor: window.devicePixelRatio || 1
        }];
    }

    async getWindows():
        Promise<readonly WindowGeometry[]> {

        return [];
    }
}
