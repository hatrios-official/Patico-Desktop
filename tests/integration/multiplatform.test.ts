import {
    describe,
    expect,
    it,
    vi,
    afterEach,
} from "vitest";

import { readFileSync } from "node:fs";

import {
    containsPoint,
    type PlatformAdapter,
    type PlatformKind,
    type ScreenGeometry,
} from "@patico/platform";

import {
    DesktopPlatformAdapter,
} from "../../apps/desktop/src/platform";

import {
    WebPlatformAdapter,
} from "../../apps/web/src/platform";

interface AdapterCase {
    readonly kind: PlatformKind;
    readonly screenId: string;
    readonly create: () => PlatformAdapter;
}

const adapters: readonly AdapterCase[] = [
    {
        kind: "desktop",
        screenId: "desktop-preview-viewport",
        create: () => new DesktopPlatformAdapter(),
    },
    {
        kind: "web",
        screenId: "web-viewport",
        create: () => new WebPlatformAdapter(),
    },
];

const viewports = [
    {
        name: "HD",
        width: 1366,
        height: 768,
        ratio: 1,
    },
    {
        name: "Full HD",
        width: 1920,
        height: 1080,
        ratio: 1.25,
    },
    {
        name: "4K",
        width: 3840,
        height: 2160,
        ratio: 2,
    },
    {
        name: "Mobile portrait",
        width: 390,
        height: 844,
        ratio: 3,
    },
    {
        name: "Mobile landscape",
        width: 844,
        height: 390,
        ratio: 3,
    },
];

function viewport(
    width: number,
    height: number,
    ratio: number,
): void {
    vi.stubGlobal("window", {
        innerWidth: width,
        innerHeight: height,
        devicePixelRatio: ratio,
    });
}

async function firstScreen(
    adapter: PlatformAdapter,
): Promise<ScreenGeometry> {
    const screens = await adapter.getScreens();

    expect(screens).toHaveLength(1);

    const screen = screens[0];

    if (!screen) {
        throw new Error("Missing screen");
    }

    return screen;
}

function readSource(path: string): string {
    return readFileSync(
        new URL(`../../${path}`, import.meta.url),
        "utf8",
    );
}

interface PackageManifest {
    readonly name: string;
    readonly version: string;
    readonly dependencies?: Record<string, string>;
    readonly devDependencies?: Record<string, string>;
    readonly optionalDependencies?: Record<string, string>;
    readonly peerDependencies?: Record<string, string>;
}

function manifest(path: string): PackageManifest {
    return JSON.parse(
        readSource(path),
    ) as PackageManifest;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

for (const configuration of adapters) {
    describe(
        `Integration: ${configuration.kind} platform`,
        () => {
            it("identifies the platform correctly", () => {
                const adapter = configuration.create();

                expect(adapter.kind).toBe(
                    configuration.kind,
                );
            });

            it("does not advertise unavailable capabilities", () => {
                const adapter = configuration.create();

                expect(adapter.capabilities).toEqual({
                    nativeOverlay: false,
                    windowGeometry: false,
                    inputPassthrough: false,
                });

                expect(Object.isFrozen(
                    adapter.capabilities,
                )).toBe(true);
            });

            it.each(viewports)(
                "reports geometry for $name",
                async ({ width, height, ratio }) => {
                    viewport(width, height, ratio);

                    const adapter =
                        configuration.create();

                    const screen =
                        await firstScreen(adapter);

                    expect(screen.id).toBe(
                        configuration.screenId,
                    );

                    expect(screen.bounds).toEqual({
                        x: 0,
                        y: 0,
                        width,
                        height,
                    });

                    expect(screen.workArea).toEqual(
                        screen.bounds,
                    );

                    expect(screen.scaleFactor)
                        .toBe(ratio);

                    expect(containsPoint(
                        screen.bounds,
                        0,
                        0,
                    )).toBe(true);

                    expect(containsPoint(
                        screen.bounds,
                        width - 1,
                        height - 1,
                    )).toBe(true);

                    expect(containsPoint(
                        screen.bounds,
                        width,
                        height,
                    )).toBe(false);
                },
            );

            it("uses a default scale factor of one", async () => {
                vi.stubGlobal("window", {
                    innerWidth: 1280,
                    innerHeight: 720,
                });

                const screen = await firstScreen(
                    configuration.create(),
                );

                expect(screen.scaleFactor).toBe(1);
            });

            it("does not enumerate external windows", async () => {
                const adapter = configuration.create();

                expect(await adapter.getWindows())
                    .toEqual([]);

                expect(adapter.capabilities.windowGeometry)
                    .toBe(false);
            });

            it("reads updated viewport geometry", async () => {
                viewport(390, 844, 3);

                const adapter = configuration.create();

                const before =
                    await firstScreen(adapter);

                viewport(844, 390, 2);

                const after =
                    await firstScreen(adapter);

                expect(before.bounds.width).toBe(390);
                expect(before.bounds.height).toBe(844);
                expect(before.scaleFactor).toBe(3);

                expect(after.bounds.width).toBe(844);
                expect(after.bounds.height).toBe(390);
                expect(after.scaleFactor).toBe(2);

                expect(before.id).toBe(after.id);
            });
        },
    );
}

describe("Integration: cross-platform compatibility", () => {
    it("reports equivalent geometry for identical viewports", async () => {
        for (const item of viewports) {
            viewport(
                item.width,
                item.height,
                item.ratio,
            );

            const desktop = await firstScreen(
                new DesktopPlatformAdapter(),
            );

            const web = await firstScreen(
                new WebPlatformAdapter(),
            );

            expect(desktop.bounds).toEqual(web.bounds);
            expect(desktop.workArea).toEqual(web.workArea);
            expect(desktop.scaleFactor).toBe(
                web.scaleFactor,
            );

            expect(desktop.id).not.toBe(web.id);
        }
    });

    it("preserves shared workspace dependencies", () => {
        const desktop = manifest(
            "apps/desktop/package.json",
        );

        const web = manifest(
            "apps/web/package.json",
        );

        const root = manifest("package.json");

        expect(desktop.version).toBe(root.version);
        expect(web.version).toBe(root.version);

        for (const dependency of [
            "@patico/engine",
            "@patico/renderer",
            "@patico/platform",
        ]) {
            expect(
                desktop.dependencies?.[dependency],
            ).toBe(root.version);

            expect(
                web.dependencies?.[dependency],
            ).toBe(root.version);
        }
    });

    it("keeps native dependencies out of the web manifest", () => {
        const desktop = manifest(
            "apps/desktop/package.json",
        );

        const web = manifest(
            "apps/web/package.json",
        );

        expect(
            desktop.dependencies?.["@tauri-apps/api"],
        ).toBe("2.13.0");

        const webDependencies = {
            ...web.dependencies,
            ...web.devDependencies,
            ...web.optionalDependencies,
            ...web.peerDependencies,
        };

        expect(
            Object.keys(webDependencies).filter(
                (name) => name.startsWith("@tauri-apps/"),
            ),
        ).toEqual([]);
    });

    it("preserves equivalent transparent pixel-art styles", () => {
        const desktop = readSource(
            "apps/desktop/src/styles.css",
        ).replace(/\r\n/g, "\n").trim();

        const web = readSource(
            "apps/web/src/styles.css",
        ).replace(/\r\n/g, "\n").trim();

        const mobileExtension = [
            "/* Keep the simulation inside the visible safe area. */",
            "#app {",
            "    inset: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);",
            "    width: auto;",
            "    height: auto;",
            "}",
        ].join("\n");

        expect(web).toBe(`${desktop}\n\n${mobileExtension}`);

        expect(desktop).toMatch(
            /background:\s*transparent/,
        );

        expect(desktop).toMatch(
            /image-rendering:\s*pixelated/,
        );

        expect(desktop).toMatch(
            /pointer-events:\s*none/,
        );

        expect(desktop).toMatch(
            /overflow:\s*hidden/,
        );
    });
});
