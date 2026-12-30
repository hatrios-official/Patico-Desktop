import { beforeEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "@patico/platform";
import {
    isNativeDesktop,
    matchesClientViewport,
    NativeViewportRefresh,
    readNativeScreens,
    readNativeViewport
} from "../../apps/desktop/src/native-geometry";

import { DesktopPlatformAdapter } from "../../apps/desktop/src/platform";

const mocks = vi.hoisted(() => ({
    isTauri: vi.fn(),
    innerSize: vi.fn(),
    scaleFactor: vi.fn(),
    availableMonitors: vi.fn(),
    getCurrentWindow: vi.fn()
}));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: mocks.isTauri }));
vi.mock("@tauri-apps/api/window", () => ({
    availableMonitors: mocks.availableMonitors,
    getCurrentWindow: mocks.getCurrentWindow
}));

const native = {
    coordinateSpace: "physical" as const,
    width: 1500,
    height: 900,
    scaleFactor: 1.25
};
const client = {
    coordinateSpace: "logical" as const,
    width: 1200,
    height: 720,
    scaleFactor: 1.25
};

function monitor(x = -1920, y = 0) {
    return {
        name: "Display",
        position: { x, y },
        size: { width: 1920, height: 1080 },
        workArea: {
            position: { x, y },
            size: { width: 1920, height: 1040 }
        },
        scaleFactor: 1.25
    };
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(done => { resolve = done; });
    return { promise, resolve };
}

beforeEach(() => {
    mocks.isTauri.mockReset().mockReturnValue(true);
    mocks.innerSize.mockReset().mockResolvedValue({width: 1500, height: 900});
    mocks.scaleFactor.mockReset().mockResolvedValue(1.25);
    mocks.availableMonitors.mockReset().mockResolvedValue([monitor()]);
    mocks.getCurrentWindow.mockReset().mockReturnValue({
        innerSize: mocks.innerSize,
        scaleFactor: mocks.scaleFactor
    });
});

describe("Native Desktop geometry", () => {
    it("does not invoke native APIs in a browser", async () => {
        mocks.isTauri.mockReturnValue(false);
        expect(isNativeDesktop()).toBe(false);
        expect(await readNativeViewport()).toBeNull();
        expect(await readNativeScreens()).toBeNull();
        expect(mocks.getCurrentWindow).not.toHaveBeenCalled();
        expect(mocks.availableMonitors).not.toHaveBeenCalled();
    });

    it("reads the actual physical client size and scale", async () => {
        expect(isNativeDesktop()).toBe(true);
        expect(await readNativeViewport()).toEqual(native);
        expect(mocks.scaleFactor).toHaveBeenCalledTimes(2);
    });

    it("normalizes native input through the existing controller", async () => {
        const apply = vi.fn();
        const controller = new ViewportController(apply);
        controller.update((await readNativeViewport())!);
        expect(controller.current).toEqual({width: 1200, height: 720, resolution: 1.25});
    });

    it("discards measurements taken during a DPI change", async () => {
        mocks.scaleFactor.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
        expect(await readNativeViewport()).toBeNull();
    });

    it("rejects minimized zero-sized native windows", async () => {
        mocks.innerSize.mockResolvedValue({width: 0, height: 0});
        await expect(readNativeViewport()).rejects.toThrow(RangeError);
    });

    it("rejects invalid native scale", async () => {
        mocks.scaleFactor.mockResolvedValue(0);
        await expect(readNativeViewport()).rejects.toThrow(RangeError);
    });

    it("propagates IPC failures", async () => {
        mocks.innerSize.mockRejectedValue(new Error("IPC unavailable"));
        await expect(readNativeViewport()).rejects.toThrow("IPC unavailable");
    });

    it("keeps negative global physical coordinates and work area", async () => {
        expect(await readNativeScreens()).toEqual([{
            id: "native-monitor-Display",
            bounds: { x: -1920, y: 0, width: 1920, height: 1080 },
            workArea: { x: -1920, y: 0, width: 1920, height: 1040 },
            scaleFactor: 1.25
        }]);
    });

    it("keeps monitors with duplicate names distinct", async () => {
        mocks.availableMonitors.mockResolvedValue([monitor(), monitor(0)]);
        const screens = (await readNativeScreens())!;
        expect(screens).toHaveLength(2);
        expect(screens[0]!.id).not.toBe(screens[1]!.id);
        expect(screens[1]!.bounds.x).toBe(0);
    });

    it("keeps duplicate monitor identities when enumeration order changes", async () => {
        mocks.availableMonitors.mockResolvedValue([monitor(), monitor(0)]);
        const first = (await readNativeScreens())!;

        mocks.availableMonitors.mockResolvedValue([monitor(0), monitor()]);
        const second = (await readNativeScreens())!;

        expect(first[0]!.id).toBe(second[1]!.id);
        expect(first[1]!.id).toBe(second[0]!.id);
    });

    it("distinguishes unnamed monitors", async () => {
        mocks.availableMonitors.mockResolvedValue([
            {...monitor(), name: null},
            {...monitor(0), name: null}
        ]);

        const screens = (await readNativeScreens())!;
        expect(screens).toHaveLength(2);
        expect(screens[0]!.id).not.toBe(screens[1]!.id);
    });

    it("preserves an empty native monitor inventory", async () => {
        mocks.availableMonitors.mockResolvedValue([]);
        expect(await readNativeScreens()).toEqual([]);
    });

    it("rejects work area outside monitor bounds", async () => {
        const bad = monitor();
        bad.workArea.size.height = 1100;
        mocks.availableMonitors.mockResolvedValue([bad]);
        await expect(readNativeScreens()).rejects.toThrow(RangeError);
    });

    it("rejects invalid monitor resolution", async () => {
        const bad = monitor();
        bad.size.width = 0;
        mocks.availableMonitors.mockResolvedValue([bad]);
        await expect(readNativeScreens()).rejects.toThrow(RangeError);
    });

    it("rejects invalid monitor scale", async () => {
        const bad = monitor();
        bad.scaleFactor = Infinity;
        mocks.availableMonitors.mockResolvedValue([bad]);
        await expect(readNativeScreens()).rejects.toThrow(RangeError);
    });

    it("matches native and browser client geometry", () => {
        expect(matchesClientViewport(native, client)).toBe(true);
        expect(matchesClientViewport(native, {...client, width: 1201})).toBe(true);
    });

    it("rejects a different client scale or WebView zoom", () => {
        expect(matchesClientViewport(native, {...client, scaleFactor: 2})).toBe(false);
    });

    it("rejects a stale client geometry", () => {
        expect(matchesClientViewport(native, {...client, height: 600})).toBe(false);
    });
});

describe("Native Desktop viewport refresh", () => {
    it("applies a successful native measurement", async () => {
        const apply = vi.fn();
        const refresh = new NativeViewportRefresh(async () => native, apply, vi.fn());
        refresh.request();
        await vi.waitFor(() => expect(apply).toHaveBeenCalledExactlyOnceWith(native));
    });

    it("coalesces repeated requests and drops stale responses", async () => {
        const first = deferred<typeof native>();
        const second = deferred<typeof native>();
        const read = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const apply = vi.fn();
        const refresh = new NativeViewportRefresh(read, apply, vi.fn());
        refresh.request();
        for (let i = 0; i < 256; i++) refresh.request();
        expect(read).toHaveBeenCalledTimes(1);
        first.resolve(native);
        await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
        expect(apply).not.toHaveBeenCalled();
        const latest = {...native, width: 1600};
        second.resolve(latest);
        await vi.waitFor(() => expect(apply).toHaveBeenCalledExactlyOnceWith(latest));
    });

    it("ignores unavailable native measurements", async () => {
        const apply = vi.fn();
        const read = vi.fn().mockResolvedValue(null);
        const refresh = new NativeViewportRefresh(read, apply, vi.fn());
        refresh.request();
        await Promise.resolve();
        expect(apply).not.toHaveBeenCalled();
    });

    it("reports IPC failure and recovers on the next request", async () => {
        const read = vi.fn().mockRejectedValueOnce(new Error("IPC")).mockResolvedValueOnce(native);
        const apply = vi.fn();
        const report = vi.fn();
        const refresh = new NativeViewportRefresh(read, apply, report);
        refresh.request();
        await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
        refresh.request();
        await vi.waitFor(() => expect(apply).toHaveBeenCalledExactlyOnceWith(native));
    });

    it("reports a rejected renderer update without losing future requests", async () => {
        const apply = vi.fn().mockImplementationOnce(() => { throw new RangeError("budget"); });
        const report = vi.fn();
        const refresh = new NativeViewportRefresh(async () => native, apply, report);
        refresh.request();
        await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
        refresh.request();
        await vi.waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
    });
});

describe("Desktop platform adapter with native geometry", () => {
    it("returns real monitor geometry in Tauri", async () => {
        const adapter = new DesktopPlatformAdapter();
        expect(await adapter.getScreens()).toEqual(await readNativeScreens());
    });

    it("keeps the browser preview geometry without native IPC", async () => {
        mocks.isTauri.mockReturnValue(false);
        vi.stubGlobal("window", {innerWidth: 800, innerHeight: 600, devicePixelRatio: 2});
        const adapter = new DesktopPlatformAdapter();
        expect(await adapter.getScreens()).toEqual([{
            id: "desktop-preview-viewport",
            bounds: {x: 0, y: 0, width: 800, height: 600},
            workArea: {x: 0, y: 0, width: 800, height: 600},
            scaleFactor: 2
        }]);
        expect(mocks.availableMonitors).not.toHaveBeenCalled();
    });

    it("does not fabricate a monitor on native IPC failure", async () => {
        mocks.availableMonitors.mockRejectedValue(new Error("IPC"));
        const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
        expect(await new DesktopPlatformAdapter().getScreens()).toEqual([]);
        expect(warning).toHaveBeenCalledTimes(1);
    });

    it("advertises implemented native capabilities in Tauri", () => {
        const adapter = new DesktopPlatformAdapter();
        expect(adapter.capabilities).toEqual({
            nativeOverlay: true, windowGeometry: true, inputPassthrough: true
        });
    });

    it("does not advertise native capabilities in browser preview", async () => {
        mocks.isTauri.mockReturnValue(false);
        const adapter = new DesktopPlatformAdapter();
        expect(adapter.capabilities).toEqual({
            nativeOverlay: false, windowGeometry: false, inputPassthrough: false
        });
        expect(await adapter.getWindows()).toEqual([]);
    });
});
