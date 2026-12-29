import {
    test,
    expect,
    type Page,
} from "@playwright/test";

interface CharacterFrame {
    readonly time: number;
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
    readonly visiblePixels: number;
    readonly width: number;
    readonly height: number;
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

async function readFrame(
    page: Page,
): Promise<CharacterFrame> {
    return page.locator("#app canvas").evaluate(
        (canvas: HTMLCanvasElement) => {
            const context = canvas.getContext("2d");

            if (!context) {
                throw new Error("Missing rendering context");
            }

            const pixels = context.getImageData(
                0,
                0,
                canvas.width,
                canvas.height,
            ).data;

            let minX = canvas.width;
            let maxX = -1;
            let minY = canvas.height;
            let maxY = -1;
            let visiblePixels = 0;

            for (
                let index = 3;
                index < pixels.length;
                index += 4
            ) {
                if ((pixels[index] ?? 0) === 0) {
                    continue;
                }

                const pixel = (index - 3) / 4;
                const x = pixel % canvas.width;
                const y = Math.floor(pixel / canvas.width);

                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
                minY = Math.min(minY, y);
                maxY = Math.max(maxY, y);

                visiblePixels += 1;
            }

            return {
                time: performance.now(),
                minX,
                maxX,
                minY,
                maxY,
                visiblePixels,
                width: canvas.width,
                height: canvas.height,
            };
        },
    );
}

async function waitForInterior(
    page: Page,
): Promise<CharacterFrame> {
    await expect.poll(
        async () => {
            const frame = await readFrame(page);

            return (
                frame.visiblePixels > 0 &&
                frame.minX >= 40 &&
                frame.maxX < frame.width / 2
            );
        },
        {
            timeout: 15000,
            intervals: [50, 100, 150],
        },
    ).toBe(true);

    return readFrame(page);
}

async function waitFrames(
    page: Page,
    duration: number,
): Promise<void> {
    await page.evaluate(
        (milliseconds) =>
            new Promise<void>((resolve) => {
                const start = performance.now();

                function frame(): void {
                    if (
                        performance.now() - start >=
                        milliseconds
                    ) {
                        resolve();
                        return;
                    }

                    requestAnimationFrame(frame);
                }

                requestAnimationFrame(frame);
            }),
        duration,
    );
}

for (const application of applications) {
    test.describe(`${application.name} movement`, () => {

        test.beforeEach(async ({ page }) => {
            await page.setViewportSize({
                width: 1280,
                height: 720,
            });

            await page.goto(application.url);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);
        });

        test("moves automatically without user input", async ({
            page,
        }) => {
            const first = await waitForInterior(page);

            await waitFrames(page, 300);

            const second = await readFrame(page);

            expect(second.visiblePixels).toBeGreaterThan(0);

            expect(second.minX).not.toBe(first.minX);
        });

        test("moves horizontally toward the right", async ({
            page,
        }) => {
            const first = await waitForInterior(page);

            await waitFrames(page, 400);

            const second = await readFrame(page);

            expect(second.visiblePixels).toBeGreaterThan(0);

            expect(second.minX).toBeGreaterThan(
                first.minX,
            );

            expect(second.maxX).toBeGreaterThan(
                first.maxX,
            );
        });

        test("maintains the provisional movement speed", async ({
            page,
        }) => {
            const first = await waitForInterior(page);

            await waitFrames(page, 1000);

            const second = await readFrame(page);

            expect(second.visiblePixels).toBeGreaterThan(0);

            const elapsed =
                (second.time - first.time) / 1000;

            const displacement =
                second.minX - first.minX;

            const speed = displacement / elapsed;

            expect(speed).toBeGreaterThanOrEqual(90);
            expect(speed).toBeLessThanOrEqual(190);
        });

        test("remains near the lower viewport boundary", async ({
            page,
        }) => {
            await waitForInterior(page);

            for (let index = 0; index < 6; index += 1) {
                const frame = await readFrame(page);

                expect(frame.visiblePixels)
                    .toBeGreaterThan(0);

                expect(frame.minY)
                    .toBeGreaterThanOrEqual(
                        frame.height - 80,
                    );

                expect(frame.maxY)
                    .toBeLessThan(frame.height);

                await waitFrames(page, 100);
            }
        });

        test("preserves continuity across consecutive samples", async ({
            page,
        }) => {
            let previous = await waitForInterior(page);

            for (let index = 0; index < 10; index += 1) {
                await waitFrames(page, 80);

                const current = await readFrame(page);

                expect(current.visiblePixels)
                    .toBeGreaterThan(0);

                const elapsed =
                    (current.time - previous.time) / 1000;

                const displacement =
                    current.minX - previous.minX;

                expect(displacement)
                    .toBeGreaterThanOrEqual(0);

                expect(displacement)
                    .toBeLessThanOrEqual(
                        elapsed * 200 + 5,
                    );

                previous = current;
            }
        });

        test("clears pixels from previous positions", async ({
            page,
        }) => {
            const first = await waitForInterior(page);

            await expect.poll(
                async () => {
                    const current = await readFrame(page);

                    return (
                        current.visiblePixels > 0 &&
                        current.minX > first.maxX + 5
                    );
                },
                {
                    timeout: 3000,
                    intervals: [50, 100],
                },
            ).toBe(true);

            const remaining = await page
                .locator("#app canvas")
                .evaluate(
                    (
                        canvas: HTMLCanvasElement,
                        previous: CharacterFrame,
                    ) => {
                        const context =
                            canvas.getContext("2d");

                        if (!context) {
                            throw new Error(
                                "Missing context",
                            );
                        }

                        const pixels =
                            context.getImageData(
                                previous.minX,
                                previous.minY,
                                previous.maxX -
                                    previous.minX + 1,
                                previous.maxY -
                                    previous.minY + 1,
                            ).data;

                        let visible = 0;

                        for (
                            let index = 3;
                            index < pixels.length;
                            index += 4
                        ) {
                            if ((pixels[index] ?? 0) > 0) {
                                visible += 1;
                            }
                        }

                        return visible;
                    },
                    first,
                );

            expect(remaining).toBe(0);
        });

        test("restarts movement automatically after reload", async ({
            page,
        }) => {
            await waitForInterior(page);

            const response = await page.reload();

            expect(response?.status()).toBe(200);

            const first = await waitForInterior(page);

            await waitFrames(page, 350);

            const second = await readFrame(page);

            expect(second.visiblePixels)
                .toBeGreaterThan(0);

            expect(second.minX)
                .toBeGreaterThan(first.minX);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);
        });

        test("continues rendering during five seconds", async ({
            page,
        }) => {
            test.setTimeout(30000);

            const errors: string[] = [];

            page.on("pageerror", (error) => {
                errors.push(error.message);
            });

            const first = await waitForInterior(page);
            const positions = new Set<number>();

            positions.add(first.minX);

            let visibleSamples = 1;

            for (let index = 0; index < 10; index += 1) {
                await waitFrames(page, 500);

                const frame = await readFrame(page);

                if (frame.visiblePixels > 0) {
                    positions.add(frame.minX);
                    visibleSamples += 1;

                    expect(frame.minY)
                        .toBeGreaterThanOrEqual(
                            frame.height - 80,
                        );
                }
            }

            expect(visibleSamples)
                .toBeGreaterThanOrEqual(8);

            expect(positions.size)
                .toBeGreaterThanOrEqual(6);

            expect(errors).toEqual([]);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);
        });
    });
}
