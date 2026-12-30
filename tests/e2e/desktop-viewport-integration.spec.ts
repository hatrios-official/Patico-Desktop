import {
    test,
    expect
} from "@playwright/test";

const url = "http://127.0.0.1:18604/";

test.describe("Desktop viewport integration", () => {
    test("protects the backing surface at 4K and DPR two", async ({
        browser
    }) => {
        const context = await browser.newContext({
            viewport: {
                width: 3840,
                height: 2160
            },
            deviceScaleFactor: 2
        });

        try {
            const page = await context.newPage();

            const errors: string[] = [];

            page.on("pageerror", error => {
                errors.push(error.message);
            });

            await page.goto(url);

            const canvas = page.locator("#app canvas");

            await expect(canvas).toHaveCount(1);

            const metrics = await canvas.evaluate(
                (element: HTMLCanvasElement) => {
                    const bounds = element.getBoundingClientRect();
                    const ctx = element.getContext("2d")!;
                    const transform = ctx.getTransform();

                    return {
                        logicalWidth: bounds.width,
                        logicalHeight: bounds.height,
                        physicalWidth: element.width,
                        physicalHeight: element.height,
                        scaleX: transform.a,
                        scaleY: transform.d,
                        smoothing: ctx.imageSmoothingEnabled
                    };
                }
            );

            expect(metrics.logicalWidth).toBe(3840);
            expect(metrics.logicalHeight).toBe(2160);

            expect(metrics.physicalWidth).toBeGreaterThanOrEqual(3840);
            expect(metrics.physicalHeight).toBeGreaterThanOrEqual(2160);

            expect(
                metrics.physicalWidth * metrics.physicalHeight
            ).toBeLessThanOrEqual(8388608);

            expect(metrics.scaleX).toBeCloseTo(
                metrics.physicalWidth / 3840,
                5
            );

            expect(metrics.scaleY).toBeCloseTo(
                metrics.physicalHeight / 2160,
                5
            );

            expect(metrics.smoothing).toBe(false);
            expect(errors).toEqual([]);
        } finally {
            await context.close();
        }
    });

    test("avoids backing-store rewrites for duplicate resize events", async ({
        page
    }) => {
        await page.goto(url);

        await expect(
            page.locator("#app canvas")
        ).toHaveCount(1);

        const writes = await page.evaluate(() => {
            const canvas =
                document.querySelector<HTMLCanvasElement>(
                    "#app canvas"
                )!;

            let count = 0;

            for (
                const dimension of ["width", "height"] as const
            ) {
                const descriptor =
                    Object.getOwnPropertyDescriptor(
                        HTMLCanvasElement.prototype,
                        dimension
                    )!;

                Object.defineProperty(canvas, dimension, {
                    configurable: true,
                    get: () => descriptor.get!.call(canvas),
                    set: (value: number) => {
                        count++;
                        descriptor.set!.call(canvas, value);
                    }
                });
            }

            for (let index = 0; index < 64; index++) {
                window.dispatchEvent(new Event("resize"));
            }

            return count;
        });

        expect(writes).toBe(0);

        await expect(
            page.locator("#app canvas")
        ).toHaveCount(1);
    });

    test("preserves the previous backing surface on budget rejection and recovers", async ({
        page
    }) => {
        const errors: string[] = [];

        page.on("pageerror", error => {
            errors.push(error.message);
        });

        await page.setViewportSize({
            width: 800,
            height: 600
        });

        await page.goto(url);

        const canvas = page.locator("#app canvas");

        async function backingDimensions() {
            return canvas.evaluate(
                (element: HTMLCanvasElement) => ({
                    width: element.width,
                    height: element.height
                })
            );
        }

        await expect.poll(backingDimensions).toEqual({
            width: 800,
            height: 600
        });

        await page.setViewportSize({
            width: 4096,
            height: 2160
        });

        await page.evaluate(() => {
            window.dispatchEvent(new Event("resize"));
        });

        await expect.poll(backingDimensions).toEqual({
            width: 800,
            height: 600
        });

        await page.setViewportSize({
            width: 1024,
            height: 768
        });

        await expect.poll(backingDimensions).toEqual({
            width: 1024,
            height: 768
        });

        await expect(canvas).toHaveCount(1);

        expect(errors).toEqual([]);
    });
});
