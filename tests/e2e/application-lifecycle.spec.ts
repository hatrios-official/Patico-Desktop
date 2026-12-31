import {
    test,
    expect,
    type Page,
} from "@playwright/test";

interface LifecycleProbe {
    requested: number;
    executed: number;
    cancelled: number;
    pending: number;
    maximumPending: number;
    setHidden: (hidden: boolean) => void;
}

interface ProbeWindow extends Window {
    __paticoLifecycle: LifecycleProbe;
}

interface ProbeSnapshot {
    requested: number;
    executed: number;
    cancelled: number;
    pending: number;
    maximumPending: number;
    hidden: boolean;
}

const applications = [
    {
        name: "Web",
        url: "http://127.0.0.1:18603/",
    },
    {
        name: "Desktop",
        url: "http://127.0.0.1:18604/",
    },
] as const;

async function installProbe(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const originalRequest =
            window.requestAnimationFrame.bind(window);

        const originalCancel =
            window.cancelAnimationFrame.bind(window);

        const pending = new Set<number>();

        let hidden = false;

        const probe: LifecycleProbe = {
            requested: 0,
            executed: 0,
            cancelled: 0,
            pending: 0,
            maximumPending: 0,

            setHidden(value: boolean): void {
                hidden = value;

                document.dispatchEvent(
                    new Event("visibilitychange"),
                );
            },
        };

        Object.defineProperty(document, "hidden", {
            configurable: true,
            get: () => hidden,
        });

        Object.defineProperty(document, "visibilityState", {
            configurable: true,
            get: () => hidden ? "hidden" : "visible",
        });

        window.requestAnimationFrame = (
            callback: FrameRequestCallback,
        ): number => {
            const id = originalRequest((timestamp) => {
                pending.delete(id);

                probe.pending = pending.size;
                probe.executed += 1;

                callback(timestamp);
            });

            pending.add(id);

            probe.requested += 1;
            probe.pending = pending.size;

            probe.maximumPending = Math.max(
                probe.maximumPending,
                pending.size,
            );

            return id;
        };

        window.cancelAnimationFrame = (
            id: number,
        ): void => {
            if (pending.delete(id)) {
                probe.cancelled += 1;
            }

            probe.pending = pending.size;

            originalCancel(id);
        };

        (window as unknown as ProbeWindow)
            .__paticoLifecycle = probe;
    });
}

async function readProbe(
    page: Page,
): Promise<ProbeSnapshot> {
    return page.evaluate(() => {
        const probe =
            (window as unknown as ProbeWindow)
                .__paticoLifecycle;

        return {
            requested: probe.requested,
            executed: probe.executed,
            cancelled: probe.cancelled,
            pending: probe.pending,
            maximumPending: probe.maximumPending,
            hidden: document.hidden,
        };
    });
}

async function setHidden(
    page: Page,
    hidden: boolean,
): Promise<void> {
    await page.evaluate((value) => {
        (window as unknown as ProbeWindow)
            .__paticoLifecycle.setHidden(value);
    }, hidden);
}

async function pageEvent(
    page: Page,
    type: "pagehide" | "pageshow",
): Promise<void> {
    await page.evaluate((eventType) => {
        window.dispatchEvent(
            new PageTransitionEvent(eventType, {
                persisted: true,
            }),
        );
    }, type);
}

async function waitActive(
    page: Page,
): Promise<void> {
    const before = await readProbe(page);

    await expect.poll(
        async () => {
            const current = await readProbe(page);

            return current.executed - before.executed;
        },
        {
            timeout: 5000,
            intervals: [50, 100],
        },
    ).toBeGreaterThanOrEqual(5);
}

async function assertSuspended(
    page: Page,
): Promise<void> {
    const before = await readProbe(page);

    expect(before.pending).toBe(0);

    await new Promise<void>((resolve) => {
        setTimeout(resolve, 300);
    });

    const after = await readProbe(page);

    expect(after.pending).toBe(0);
    expect(after.executed).toBe(before.executed);
    expect(after.requested).toBe(before.requested);
}

async function readPixels(
    page: Page,
): Promise<string> {
    return page.locator("#app canvas").evaluate(
        (canvas: HTMLCanvasElement) =>
            canvas.toDataURL("image/png"),
    );
}

async function readPosition(
    page: Page,
): Promise<number> {
    return page.locator("#app canvas").evaluate(
        (canvas: HTMLCanvasElement) => {
            const context = canvas.getContext("2d");

            if (!context) {
                throw new Error("Missing context");
            }

            const bandHeight = Math.min(
                canvas.height,
                80,
            );

            const pixels = context.getImageData(
                0,
                canvas.height - bandHeight,
                canvas.width,
                bandHeight,
            ).data;

            let minX = canvas.width;

            for (
                let index = 3;
                index < pixels.length;
                index += 4
            ) {
                if ((pixels[index] ?? 0) > 0) {
                    const pixel = (index - 3) / 4;

                    minX = Math.min(
                        minX,
                        pixel % canvas.width,
                    );
                }
            }

            return minX === canvas.width
                ? -1
                : minX;
        },
    );
}

async function waitInterior(
    page: Page,
): Promise<void> {
    await expect.poll(
        async () => {
            const position = await readPosition(page);

            return position >= 40 && position < 400;
        },
        {
            timeout: 10000,
            intervals: [50, 100],
        },
    ).toBe(true);
}

for (const application of applications) {
    test.describe(`${application.name} lifecycle`, () => {
        test.beforeEach(async ({ page }, testInfo) => {
            if (
                ["preserves rendered pixels while suspended", "resumes without accumulating hidden time"].includes(testInfo.title)) {
                await page.clock.install();
                await page.addInitScript(() => { Math.random = () => 0.25; });
            }
            await installProbe(page);

            await page.goto(application.url);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);

            await waitActive(page);
        });

        test("starts exactly one animation loop", async ({
            page,
        }) => {
            const probe = await readProbe(page);

            expect(probe.executed)
                .toBeGreaterThanOrEqual(5);

            expect(probe.pending).toBe(1);
            expect(probe.maximumPending).toBe(1);
        });

        test("suspends when document becomes hidden", async ({
            page,
        }) => {
            const before = await readProbe(page);

            await setHidden(page, true);

            await assertSuspended(page);

            const after = await readProbe(page);

            expect(after.hidden).toBe(true);

            expect(after.cancelled)
                .toBeGreaterThan(before.cancelled);
        });

        test("resumes automatically when visible", async ({
            page,
        }) => {
            await setHidden(page, true);

            await assertSuspended(page);

            await setHidden(page, false);

            await waitActive(page);

            const probe = await readProbe(page);

            expect(probe.hidden).toBe(false);
            expect(probe.pending).toBe(1);
            expect(probe.maximumPending).toBe(1);
        });

        test("preserves rendered pixels while suspended", async ({
            page,
        }) => {
            if (application.name === "Desktop" || application.name === "Web") {
                await page.clock.runFor(2300);
                expect(await readPosition(page)).toBeGreaterThanOrEqual(0);
                expect(await readPosition(page)).toBeLessThan(80);
            } else {
                await waitInterior(page);
            }

            await setHidden(page, true);

            const before = await readPixels(page);

            await assertSuspended(page);

            const after = await readPixels(page);

            expect(after).toBe(before);
        });

        test("resumes without accumulating hidden time", async ({
            page,
        }) => {
            if (application.name === "Desktop" || application.name === "Web") {
                await page.clock.runFor(2300);
                expect(await readPosition(page)).toBeGreaterThanOrEqual(0);
                expect(await readPosition(page)).toBeLessThan(80);
            } else {
                await waitInterior(page);
            }

            await setHidden(page, true);

            const before = await readPosition(page);

            if (application.name === "Desktop" || application.name === "Web") {
                expect(before).toBeGreaterThanOrEqual(0);
                const frozen = await readPixels(page);
                const suspended = await readProbe(page);
                await page.clock.fastForward(2000);
                expect(await readPixels(page)).toBe(frozen);
                expect((await readProbe(page)).executed).toBe(suspended.executed);
                await setHidden(page, false);
                await page.clock.runFor(100);
                const resumed = await readPosition(page);
                expect(resumed).toBeGreaterThanOrEqual(before);
                expect(resumed - before).toBeLessThanOrEqual(6);
                await page.clock.runFor(500);
                expect(await readPosition(page)).toBeGreaterThan(resumed);
                expect((await readProbe(page)).maximumPending).toBe(1);
                return;
            }
            expect(before).toBeGreaterThanOrEqual(40);

            await new Promise<void>((resolve) => {
                setTimeout(resolve, 2000);
            });

            expect(await readPosition(page)).toBe(before);

            const resumed = await page.evaluate(
                () => new Promise<number>((resolve) => {
                    const probe =
                        (window as unknown as ProbeWindow)
                            .__paticoLifecycle;

                    probe.setHidden(false);

                    const start = probe.executed;

                    const timer = window.setInterval(() => {
                        if (probe.executed <= start) {
                            return;
                        }

                        window.clearInterval(timer);

                        probe.setHidden(true);

                        const canvas =
                            document.querySelector("canvas");

                        if (!canvas) {
                            resolve(-1);
                            return;
                        }

                        const context =
                            canvas.getContext("2d");

                        if (!context) {
                            resolve(-1);
                            return;
                        }

                        const height = Math.min(
                            canvas.height,
                            80,
                        );

                        const pixels = context.getImageData(
                            0,
                            canvas.height - height,
                            canvas.width,
                            height,
                        ).data;

                        let minX = canvas.width;

                        for (
                            let index = 3;
                            index < pixels.length;
                            index += 4
                        ) {
                            if ((pixels[index] ?? 0) > 0) {
                                minX = Math.min(
                                    minX,
                                    ((index - 3) / 4) %
                                        canvas.width,
                                );
                            }
                        }

                        resolve(
                            minX === canvas.width
                                ? -1
                                : minX,
                        );
                    }, 1);
                }),
            );

            expect(resumed).toBeGreaterThanOrEqual(before);

            expect(resumed - before)
                .toBeLessThanOrEqual(30);

            await setHidden(page, false);

            await waitActive(page);
        });

        test("ignores duplicate resume events", async ({
            page,
        }) => {
            await page.evaluate(() => {
                const probe =
                    (window as unknown as ProbeWindow)
                        .__paticoLifecycle;

                for (let index = 0; index < 20; index += 1) {
                    probe.setHidden(false);

                    window.dispatchEvent(
                        new PageTransitionEvent("pageshow"),
                    );
                }
            });

            await waitActive(page);

            const probe = await readProbe(page);

            expect(probe.pending).toBe(1);
            expect(probe.maximumPending).toBe(1);
        });

        test("suspends on pagehide", async ({
            page,
        }) => {
            await pageEvent(page, "pagehide");

            await assertSuspended(page);
        });

        test("resumes on pageshow", async ({
            page,
        }) => {
            await pageEvent(page, "pagehide");

            await assertSuspended(page);

            await pageEvent(page, "pageshow");

            await waitActive(page);

            const probe = await readProbe(page);

            expect(probe.pending).toBe(1);
            expect(probe.maximumPending).toBe(1);
        });

        test("resizes while suspended without restarting", async ({
            page,
        }) => {
            await setHidden(page, true);

            await page.setViewportSize({
                width: 1024,
                height: 768,
            });

            await expect.poll(
                async () => page
                    .locator("#app canvas")
                    .evaluate(
                        (canvas: HTMLCanvasElement) => ({
                            width: canvas.width,
                            height: canvas.height,
                        }),
                    ),
            ).toEqual({
                width: 1024,
                height: 768,
            });

            await assertSuspended(page);

            await setHidden(page, false);

            await waitActive(page);

            await expect.poll(
                () => readPosition(page),
            ).toBeGreaterThanOrEqual(0);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);
        });

        test("survives repeated suspension cycles", async ({
            page,
        }) => {
            const errors: string[] = [];

            page.on("pageerror", (error) => {
                errors.push(error.message);
            });

            for (let index = 0; index < 10; index += 1) {
                await setHidden(page, true);

                await assertSuspended(page);

                await setHidden(page, false);

                await waitActive(page);

                const probe = await readProbe(page);

                expect(probe.pending).toBe(1);
                expect(probe.maximumPending).toBe(1);
            }

            expect(errors).toEqual([]);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);
        });
    });
}
