export type PlatformKind =
    | "desktop"
    | "web";

export interface Rectangle {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface ScreenGeometry {
    readonly id: string;
    readonly bounds: Rectangle;
    readonly workArea: Rectangle;
    readonly scaleFactor: number;
}

export interface WindowGeometry {
    readonly id: string;
    readonly bounds: Rectangle;
    readonly visible: boolean;
    readonly focused: boolean;
}

export interface PlatformCapabilities {
    readonly nativeOverlay: boolean;
    readonly windowGeometry: boolean;
    readonly inputPassthrough: boolean;
}

export interface PlatformAdapter {
    readonly kind: PlatformKind;
    readonly capabilities: PlatformCapabilities;

    getScreens():
        Promise<readonly ScreenGeometry[]>;

    getWindows():
        Promise<readonly WindowGeometry[]>;
}

export function containsPoint(
    bounds: Rectangle,
    x: number,
    y: number
): boolean {
    return (
        x >= bounds.x &&
        y >= bounds.y &&
        x < bounds.x + bounds.width &&
        y < bounds.y + bounds.height
    );
}

export * from "./viewport-metrics";
export * from "./viewport-controller";

export * from "./dpi-controller";
