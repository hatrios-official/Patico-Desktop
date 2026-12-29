import {
    test,
    expect,
    type Page,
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

const profiles = [
    { name: "HD", width: 1366, height: 768, dpr: 1, mobile: false },
    { name: "Full HD", width: 1920, height: 1080, dpr: 1, mobile: false },
    { name: "Scaled desktop", width: 1536, height: 864, dpr: 1.25, mobile: false },
    { name: "QHD", width: 2560, height: 1440, dpr: 1, mobile: false },
    { name: "4K", width: 3840, height: 2160, dpr: 1, mobile: false },
    { name: "Retina", width: 1440, height: 900, dpr: 2, mobile: false },
    { name: "Android portrait", width: 360, height: 800, dpr: 3, mobile: true },
    { name: "Android landscape", width: 800, height: 360, dpr: 3, mobile: true },
    { name: "iPhone portrait", width: 390, height: 844, dpr: 3, mobile: true },
    { name: "iPhone landscape", width: 844, height: 390, dpr: 3, mobile: true },
    { name: "Tablet portrait", width: 768, height: 1024, dpr: 2, mobile: true },
    { name: "Tablet landscape", width: 1024, height: 768, dpr: 2, mobile: true },
] as const;

async function assertGeometry(
    page: Page,
    width: number,
    height: number,
    dpr: number,
): Promise<void> {
    const canvas = page.locator("#app canvas");

    await expect(canvas).toHaveCount(1);

    const effectiveDpr = Math.min(dpr, 2);

    await expect.poll(async () =>
        canvas.evaluate((element: HTMLCanvasElement) => {
            const bounds = element.getBoundingClientRect();

            return {
                x: bounds.x,
                y: bounds.y,
                width: bounds.width,
                height: bounds.height,
                backingWidth: element.width,
                backingHeight: element.height,
                dpr: window.devicePixelRatio,
                viewportWidth: window.innerWidth,
                viewportHeight: window.innerHeight,
                scrollWidth: document.documentElement.scrollWidth,
                scrollHeight: document.documentElement.scrollHeight,
            };
        }),
    ).toEqual({
        x: 0,
        y: 0,
        width,
        height,
        backingWidth: Math.floor(width * effectiveDpr),
        backingHeight: Math.floor(height * effectiveDpr),
        dpr,
        viewportWidth: width,
        viewportHeight: height,
        scrollWidth: width,
        scrollHeight: height,
    });

    await expect(canvas).toHaveCSS(
        "image-rendering",
        "pixelated",
    );

    await expect(canvas).toHaveCSS(
        "pointer-events",
        "none",
    );

    await expect(canvas).toHaveCSS(
        "background-color",
        "rgba(0, 0, 0, 0)",
    );
}

async function assertVisibleCharacter(
    page: Page,
): Promise<void> {
    await expect.poll(
        async () => page.locator("#app canvas").evaluate(
            (canvas: HTMLCanvasElement) => {
                const context = canvas.getContext("2d");

                if (!context) {
                    return false;
                }

                const dpr = Math.min(
                    window.devicePixelRatio || 1,
                    2,
                );

                const bandHeight = Math.min(
                    canvas.height,
                    Math.ceil(80 * dpr),
                );

                const pixels = context.getImageData(
                    0,
                    canvas.height - bandHeight,
                    canvas.width,
                    bandHeight,
                ).data;

                let visible = 0;
                let transparent = 0;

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

                return (
                    visible > 0 &&
                    transparent > 0 &&
                    context.imageSmoothingEnabled === false
                );
            },
        ),
        {
            timeout: 10000,
            intervals: [100, 200, 300],
        },
    ).toBe(true);
}

for (const application of applications) {
    test.describe(`${application.name} resolution and DPI`, () => {

        for (const profile of profiles) {
            test(`renders ${profile.name} at DPR ${profile.dpr}`, async ({
                browser,
            }) => {
                const context = await browser.newContext({
                    viewport: {
                        width: profile.width,
                        height: profile.height,
                    },
                    deviceScaleFactor: profile.dpr,
                    isMobile: profile.mobile,
                    hasTouch: profile.mobile,
                });

                try {
                    const page = await context.newPage();
                    const errors: string[] = [];

                    page.on("pageerror", (error) => {
                        errors.push(error.message);
                    });

                    const response = await page.goto(
                        application.url,
                    );

                    expect(response?.status()).toBe(200);

                    await assertGeometry(
                        page,
                        profile.width,
                        profile.height,
                        profile.dpr,
                    );

                    await assertVisibleCharacter(page);

                    expect(errors).toEqual([]);
                }
                finally {
                    await context.close();
                }
            });
        }

        test("resizes the rendering surface dynamically", async ({
            page,
        }) => {
            await page.goto(application.url);

            const sizes = [
                { width: 1280, height: 720 },
                { width: 1920, height: 1080 },
                { width: 800, height: 600 },
                { width: 1366, height: 768 },
            ];

            for (const size of sizes) {
                await page.setViewportSize(size);

                await assertGeometry(
                    page,
                    size.width,
                    size.height,
                    1,
                );

                await assertVisibleCharacter(page);
            }
        });

        test("adapts to mobile orientation changes", async ({
            browser,
        }) => {
            const context = await browser.newContext({
                viewport: {
                    width: 390,
                    height: 844,
                },
                deviceScaleFactor: 3,
                isMobile: true,
                hasTouch: true,
            });

            try {
                const page = await context.newPage();

                await page.goto(application.url);

                await assertGeometry(page, 390, 844, 3);
                await assertVisibleCharacter(page);

                await page.setViewportSize({
                    width: 844,
                    height: 390,
                });

                await assertGeometry(page, 844, 390, 3);
                await assertVisibleCharacter(page);

                await page.setViewportSize({
                    width: 390,
                    height: 844,
                });

                await assertGeometry(page, 390, 844, 3);
                await assertVisibleCharacter(page);
            }
            finally {
                await context.close();
            }
        });

        test("caps backing resolution at DPR two", async ({
            browser,
        }) => {
            const context = await browser.newContext({
                viewport: {
                    width: 400,
                    height: 800,
                },
                deviceScaleFactor: 4,
            });

            try {
                const page = await context.newPage();

                await page.goto(application.url);

                await assertGeometry(page, 400, 800, 4);

                const dimensions = await page
                    .locator("#app canvas")
                    .evaluate((canvas: HTMLCanvasElement) => ({
                        width: canvas.width,
                        height: canvas.height,
                    }));

                expect(dimensions).toEqual({
                    width: 800,
                    height: 1600,
                });

                await assertVisibleCharacter(page);
            }
            finally {
                await context.close();
            }
        });

        test("preserves a single canvas across repeated resizing", async ({
            page,
        }) => {
            await page.goto(application.url);

            for (let index = 0; index < 12; index += 1) {
                const width = 800 + index * 40;
                const height = 600 + index * 20;

                await page.setViewportSize({
                    width,
                    height,
                });

                await assertGeometry(
                    page,
                    width,
                    height,
                    1,
                );
            }

            await assertVisibleCharacter(page);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);
        });
    });
}
