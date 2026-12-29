import { describe, expect, it } from "vitest";

import { containsPoint } from "@patico/platform";

import type {
    Rectangle,
    ScreenGeometry,
    WindowGeometry,
    PlatformCapabilities,
    PlatformAdapter,
} from "@patico/platform";

const bounds: Rectangle = {
    x: 100,
    y: 200,
    width: 300,
    height: 400,
};

describe("Platform: rectangle containment", () => {
    it.each([
        [100, 200, true],
        [399, 200, true],
        [100, 599, true],
        [399, 599, true],
        [250, 400, true],
        [400, 200, false],
        [100, 600, false],
        [400, 600, false],
        [99, 200, false],
        [100, 199, false],
        [401, 400, false],
        [250, 601, false],
        [0, 0, false],
        [-100, -200, false],
        [399.999, 599.999, true],
        [99.999, 200, false],
        [100, 199.999, false],
        [400.001, 400, false],
    ])(
        "evaluates point (%s, %s) as %s",
        (x, y, expected) => {
            expect(
                containsPoint(bounds, x, y),
            ).toBe(expected);
        },
    );
});

describe("Platform: empty rectangles", () => {
    it.each([
        { x: 0, y: 0, width: 0, height: 100 },
        { x: 0, y: 0, width: 100, height: 0 },
        { x: 0, y: 0, width: 0, height: 0 },
        { x: 0, y: 0, width: -100, height: 100 },
        { x: 0, y: 0, width: 100, height: -100 },
    ])(
        "rejects containment in $width x $height",
        (rectangle) => {
            expect(
                containsPoint(rectangle, 0, 0),
            ).toBe(false);
        },
    );
});

describe("Platform: display resolutions", () => {
    it.each([
        [1280, 720],
        [1366, 768],
        [1920, 1080],
        [2560, 1440],
        [3840, 2160],
        [7680, 4320],
    ])(
        "evaluates screen boundaries at %i x %i",
        (width, height) => {
            const rectangle: Rectangle = {
                x: 0,
                y: 0,
                width,
                height,
            };

            expect(
                containsPoint(rectangle, 0, 0),
            ).toBe(true);

            expect(
                containsPoint(
                    rectangle,
                    width - 1,
                    height - 1,
                ),
            ).toBe(true);

            expect(
                containsPoint(rectangle, width, 0),
            ).toBe(false);

            expect(
                containsPoint(rectangle, 0, height),
            ).toBe(false);
        },
    );
});

describe("Platform: multiple display coordinates", () => {
    const primary: Rectangle = {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    };

    const left: Rectangle = {
        x: -1920,
        y: 0,
        width: 1920,
        height: 1080,
    };

    const right: Rectangle = {
        x: 1920,
        y: 0,
        width: 2560,
        height: 1440,
    };

    const upper: Rectangle = {
        x: 0,
        y: -1080,
        width: 1920,
        height: 1080,
    };

    it("supports a display left of the primary", () => {
        expect(
            containsPoint(left, -1920, 0),
        ).toBe(true);

        expect(
            containsPoint(left, -1, 1079),
        ).toBe(true);
    });

    it("supports a display right of the primary", () => {
        expect(
            containsPoint(right, 1920, 0),
        ).toBe(true);

        expect(
            containsPoint(right, 4479, 1439),
        ).toBe(true);
    });

    it("supports a display above the primary", () => {
        expect(
            containsPoint(upper, 0, -1080),
        ).toBe(true);

        expect(
            containsPoint(upper, 1919, -1),
        ).toBe(true);
    });

    it("keeps adjacent horizontal displays separate", () => {
        expect(
            containsPoint(left, 0, 0),
        ).toBe(false);

        expect(
            containsPoint(primary, 0, 0),
        ).toBe(true);

        expect(
            containsPoint(primary, 1920, 0),
        ).toBe(false);

        expect(
            containsPoint(right, 1920, 0),
        ).toBe(true);
    });

    it("keeps adjacent vertical displays separate", () => {
        expect(
            containsPoint(upper, 0, 0),
        ).toBe(false);

        expect(
            containsPoint(primary, 0, 0),
        ).toBe(true);
    });
});

describe("Platform: geometry contracts", () => {
    const screen: ScreenGeometry = {
        id: "test-screen",
        bounds: {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        },
        workArea: {
            x: 0,
            y: 0,
            width: 1920,
            height: 1040,
        },
        scaleFactor: 1.25,
    };

    const window: WindowGeometry = {
        id: "test-window",
        bounds: {
            x: 200,
            y: 100,
            width: 800,
            height: 600,
        },
        visible: true,
        focused: true,
    };

    it("distinguishes screen bounds from work area", () => {
        expect(
            containsPoint(screen.bounds, 100, 1060),
        ).toBe(true);

        expect(
            containsPoint(screen.workArea, 100, 1060),
        ).toBe(false);
    });

    it("evaluates window geometry independently", () => {
        expect(
            containsPoint(window.bounds, 200, 100),
        ).toBe(true);

        expect(
            containsPoint(window.bounds, 1000, 700),
        ).toBe(false);
    });

    it("preserves display scaling metadata", () => {
        expect(screen.scaleFactor).toBe(1.25);
    });

    it("preserves window visibility and focus metadata", () => {
        expect(window.visible).toBe(true);
        expect(window.focused).toBe(true);
    });

    it("supports an isolated web adapter contract", async () => {
        const capabilities: PlatformCapabilities = {
            nativeOverlay: false,
            windowGeometry: false,
            inputPassthrough: false,
        };

        const adapter: PlatformAdapter = {
            kind: "web",
            capabilities,
            async getScreens() {
                return [screen];
            },
            async getWindows() {
                return [];
            },
        };

        expect(adapter.kind).toBe("web");

        expect(adapter.capabilities).toEqual({
            nativeOverlay: false,
            windowGeometry: false,
            inputPassthrough: false,
        });

        expect(await adapter.getScreens()).toEqual([
            screen,
        ]);

        expect(await adapter.getWindows()).toEqual([]);
    });

    it("supports an isolated desktop adapter contract", async () => {
        const adapter: PlatformAdapter = {
            kind: "desktop",
            capabilities: {
                nativeOverlay: true,
                windowGeometry: true,
                inputPassthrough: true,
            },
            async getScreens() {
                return [screen];
            },
            async getWindows() {
                return [window];
            },
        };

        expect(adapter.kind).toBe("desktop");

        expect(adapter.capabilities.nativeOverlay).toBe(true);
        expect(adapter.capabilities.windowGeometry).toBe(true);
        expect(adapter.capabilities.inputPassthrough).toBe(true);

        expect(await adapter.getScreens()).toEqual([
            screen,
        ]);

        expect(await adapter.getWindows()).toEqual([
            window,
        ]);
    });
});

describe("Platform: deterministic geometry", () => {
    it("does not mutate rectangle definitions", () => {
        const rectangle = Object.freeze({
            ...bounds,
        });

        const original = { ...rectangle };

        containsPoint(rectangle, 200, 300);
        containsPoint(rectangle, -100, -200);

        expect(rectangle).toEqual(original);
    });

    it("returns consistent results for identical inputs", () => {
        for (let index = 0; index < 1000; index++) {
            expect(
                containsPoint(bounds, 250, 400),
            ).toBe(true);

            expect(
                containsPoint(bounds, 400, 600),
            ).toBe(false);
        }
    });

    it("evaluates 36000 spatial samples deterministically", () => {
        const rectangle: Rectangle = {
            x: -100,
            y: -100,
            width: 200,
            height: 200,
        };

        let evaluations = 0;

        for (let y = -90; y < 90; y++) {
            for (let x = -100; x < 100; x++) {
                expect(
                    containsPoint(rectangle, x, y),
                ).toBe(true);

                evaluations++;
            }
        }

        expect(evaluations).toBe(36000);
    });
});
