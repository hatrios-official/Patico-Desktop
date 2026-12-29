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

    test.describe(`${application.name} startup`, () => {

        test("serves the production document", async ({
            page,
        }) => {
            const response = await page.goto(
                application.url,
            );

            expect(response).not.toBeNull();
            expect(response?.status()).toBe(200);

            await expect(page).toHaveTitle(
                "Patico Desktop",
            );
        });

        test("initializes automatically without user input", async ({
            page,
        }) => {
            await page.goto(application.url);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);

            await expect(
                page.locator("#app canvas"),
            ).toBeVisible();
        });

        test("creates an accessible rendering context", async ({
            page,
        }) => {
            await page.goto(application.url);

            const canvas = page.locator("#app canvas");

            await expect(canvas).toHaveCount(1);

            const surface = await canvas.evaluate(
                (element: HTMLCanvasElement) => ({
                    width: element.width,
                    height: element.height,
                    contextAvailable:
                        element.getContext("2d") !== null,
                }),
            );

            expect(surface.width).toBeGreaterThan(1);
            expect(surface.height).toBeGreaterThan(1);
            expect(surface.contextAvailable).toBe(true);
        });

        test("renders without manual controls", async ({
            page,
        }) => {
            await page.goto(application.url);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);

            await expect(
                page.locator(
                    "button, input, select, textarea, [role=button]",
                ),
            ).toHaveCount(0);
        });

        test("starts without JavaScript errors", async ({
            page,
        }) => {
            const errors: string[] = [];

            page.on("pageerror", (error) => {
                errors.push(error.message);
            });

            page.on("console", (message) => {
                if (message.type() === "error") {
                    errors.push(message.text());
                }
            });

            await page.goto(application.url);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);

            await page.evaluate(
                () => new Promise<void>((resolve) => {
                    let frames = 0;

                    function frame(): void {
                        frames += 1;

                        if (frames >= 12) {
                            resolve();
                            return;
                        }

                        requestAnimationFrame(frame);
                    }

                    requestAnimationFrame(frame);
                }),
            );

            expect(errors).toEqual([]);
        });

        test("automatically initializes after reload", async ({
            page,
        }) => {
            await page.goto(application.url);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);

            const response = await page.reload();

            expect(response?.status()).toBe(200);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);

            await expect(
                page.locator("#app canvas"),
            ).toBeVisible();
        });

        test("draws character pixels automatically", async ({
            page,
        }) => {
            await page.goto(application.url);

            const canvas = page.locator("#app canvas");

            await expect(canvas).toHaveCount(1);

            await expect.poll(
                async () => canvas.evaluate(
                    (element: HTMLCanvasElement) => {
                        const context =
                            element.getContext("2d");

                        if (!context) {
                            return 0;
                        }

                        const pixels = context.getImageData(
                            0,
                            0,
                            element.width,
                            element.height,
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
                ),
                {
                    timeout: 5000,
                    intervals: [100, 200, 300],
                },
            ).toBeGreaterThan(0);
        });

        test("does not create duplicate rendering surfaces", async ({
            page,
        }) => {
            await page.goto(application.url);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);

            await page.setViewportSize({
                width: 1024,
                height: 768,
            });

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);

            await page.setViewportSize({
                width: 1280,
                height: 720,
            });

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);
        });
    });
}
