import {
    test,
    expect,
} from "@playwright/test";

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

for (const application of applications) {
    test.describe(`${application.name} canvas transparency`, () => {

        test.beforeEach(async ({ page }) => {
            await page.goto(application.url);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);
        });

        test("preserves transparent document backgrounds", async ({
            page,
        }) => {
            const backgrounds = await page.evaluate(() => ({
                html: getComputedStyle(
                    document.documentElement,
                ).backgroundColor,

                body: getComputedStyle(
                    document.body,
                ).backgroundColor,

                htmlImage: getComputedStyle(
                    document.documentElement,
                ).backgroundImage,

                bodyImage: getComputedStyle(
                    document.body,
                ).backgroundImage,
            }));

            expect(backgrounds.html).toBe(
                "rgba(0, 0, 0, 0)",
            );

            expect(backgrounds.body).toBe(
                "rgba(0, 0, 0, 0)",
            );

            expect(backgrounds.htmlImage).toBe("none");
            expect(backgrounds.bodyImage).toBe("none");
        });

        test("preserves a transparent application container", async ({
            page,
        }) => {
            const container = page.locator("#app");

            await expect(container).toHaveCSS(
                "background-color",
                "rgba(0, 0, 0, 0)",
            );

            await expect(container).toHaveCSS(
                "background-image",
                "none",
            );
        });

        test("preserves a transparent canvas background", async ({
            page,
        }) => {
            const canvas = page.locator("#app canvas");

            await expect(canvas).toHaveCSS(
                "background-color",
                "rgba(0, 0, 0, 0)",
            );

            await expect(canvas).toHaveCSS(
                "background-image",
                "none",
            );
        });

        test("enables the rendering alpha channel", async ({
            page,
        }) => {
            const attributes = await page
                .locator("#app canvas")
                .evaluate((element: HTMLCanvasElement) => {
                    const context = element.getContext("2d");

                    return context
                        ? context.getContextAttributes()
                        : null;
                });

            expect(attributes).not.toBeNull();
            expect(attributes?.alpha).toBe(true);
        });

        test("renders pixel art without image smoothing", async ({
            page,
        }) => {
            const canvas = page.locator("#app canvas");

            await expect(canvas).toHaveCSS(
                "image-rendering",
                "pixelated",
            );

            const smoothing = await canvas.evaluate(
                (element: HTMLCanvasElement) =>
                    element.getContext("2d")
                        ?.imageSmoothingEnabled,
            );

            expect(smoothing).toBe(false);
        });

        test("does not intercept browser pointer events", async ({
            page,
        }) => {
            await expect(
                page.locator("#app"),
            ).toHaveCSS("pointer-events", "none");

            await expect(
                page.locator("#app canvas"),
            ).toHaveCSS("pointer-events", "none");

            const intercepted = await page.evaluate(() => {
                const target = document.elementFromPoint(
                    window.innerWidth / 2,
                    window.innerHeight / 2,
                );

                return target?.closest("#app") != null;
            });

            expect(intercepted).toBe(false);
        });

        test("covers the viewport without scrollbars", async ({
            page,
        }) => {
            const geometry = await page
                .locator("#app canvas")
                .evaluate((element: HTMLCanvasElement) => {
                    const bounds =
                        element.getBoundingClientRect();

                    return {
                        x: bounds.x,
                        y: bounds.y,
                        width: bounds.width,
                        height: bounds.height,
                        canvasWidth: element.width,
                        canvasHeight: element.height,
                        viewportWidth: window.innerWidth,
                        viewportHeight: window.innerHeight,
                        scrollWidth:
                            document.documentElement.scrollWidth,
                        scrollHeight:
                            document.documentElement.scrollHeight,
                    };
                });

            expect(geometry.x).toBe(0);
            expect(geometry.y).toBe(0);

            expect(geometry.width).toBe(
                geometry.viewportWidth,
            );

            expect(geometry.height).toBe(
                geometry.viewportHeight,
            );

            expect(geometry.canvasWidth).toBe(
                geometry.viewportWidth,
            );

            expect(geometry.canvasHeight).toBe(
                geometry.viewportHeight,
            );

            expect(geometry.scrollWidth).toBe(
                geometry.viewportWidth,
            );

            expect(geometry.scrollHeight).toBe(
                geometry.viewportHeight,
            );
        });

        test("draws visible characters over transparent pixels", async ({
            page,
        }) => {
            const canvas = page.locator("#app canvas");

            await expect.poll(
                async () => canvas.evaluate(
                    (element: HTMLCanvasElement) => {
                        const context =
                            element.getContext("2d");

                        if (!context) {
                            return false;
                        }

                        const pixels = context.getImageData(
                            0,
                            0,
                            element.width,
                            element.height,
                        ).data;

                        let transparent = 0;
                        let visible = 0;

                        for (
                            let index = 3;
                            index < pixels.length;
                            index += 4
                        ) {
                            if (pixels[index] === 0) {
                                transparent += 1;
                            }
                            else {
                                visible += 1;
                            }
                        }

                        const total = element.width *
                            element.height;

                        return (
                            visible > 0 &&
                            transparent > 0 &&
                            transparent + visible === total
                        );
                    },
                ),
                {
                    timeout: 5000,
                    intervals: [100, 200, 300],
                },
            ).toBe(true);
        });
    });
}
