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

function isLocalResource(
    address: string,
    applicationUrl: string,
): boolean {
    const resource = new URL(address);
    const application = new URL(applicationUrl);

    return resource.origin === application.origin;
}

async function readPosition(
    page: Page,
): Promise<number> {
    return page.locator("#app canvas").evaluate(
        (canvas: HTMLCanvasElement) => {
            const context = canvas.getContext("2d");

            if (!context) {
                throw new Error("Missing rendering context");
            }

            const height = Math.min(canvas.height, 80);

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
                if (
                    pixels[index - 3] === 249 &&
                    pixels[index - 2] === 201 &&
                    pixels[index - 1] === 78 &&
                    pixels[index] === 255
                ) {
                    minX = Math.min(
                        minX,
                        ((index - 3) / 4) % canvas.width,
                    );
                }
            }

            return minX === canvas.width ? -1 : minX;
        },
    );
}

async function assertRendering(
    page: Page,
): Promise<void> {
    await expect(
        page.locator("#app canvas"),
    ).toHaveCount(1);

    await expect.poll(
        () => readPosition(page),
        {
            timeout: 10000,
            intervals: [50, 100, 200],
        },
    ).toBeGreaterThanOrEqual(0);
}

async function assertMovement(
    page: Page,
): Promise<void> {
    await assertRendering(page);

    const initial = await readPosition(page);

    await expect.poll(
        async () => {
            const current = await readPosition(page);

            return (
                current >= 0 &&
                Math.abs(current - initial) >= 10
            );
        },
        {
            timeout: 5000,
            intervals: [50, 100, 200],
        },
    ).toBe(true);
}

for (const application of applications) {
    test.describe(`${application.name} network isolation`, () => {

        test.beforeEach(async ({ page }) => {
            await page.addInitScript(() => {
                Math.random = () => 0.25;
            });
        });

        test("loads resources exclusively from the same origin", async ({
            page,
        }) => {
            const requests: string[] = [];

            page.on("request", (request) => {
                requests.push(request.url());
            });

            const response = await page.goto(application.url);

            expect(response?.status()).toBe(200);

            await assertRendering(page);

            expect(requests.length).toBeGreaterThanOrEqual(3);

            expect(
                requests.filter(
                    (url) => !isLocalResource(
                        url,
                        application.url,
                    ),
                ),
            ).toEqual([]);

            const resources = await page.evaluate(() =>
                performance
                    .getEntriesByType("resource")
                    .map((entry) => entry.name),
            );

            expect(
                resources.filter(
                    (url) => !isLocalResource(
                        url,
                        application.url,
                    ),
                ),
            ).toEqual([]);
        });

        test("starts with external network requests blocked", async ({
            page,
            context,
        }) => {
            const blocked: string[] = [];

            await context.route("**/*", async (route) => {
                const url = route.request().url();

                if (isLocalResource(url, application.url)) {
                    await route.continue();
                    return;
                }

                blocked.push(url);

                await route.abort("blockedbyclient");
            });

            const response = await page.goto(application.url);

            expect(response?.status()).toBe(200);

            await assertMovement(page);

            expect(blocked).toEqual([]);
        });

        test("does not initiate external requests during execution", async ({
            page,
        }) => {
            const external: string[] = [];

            page.on("request", (request) => {
                if (!isLocalResource(
                    request.url(),
                    application.url,
                )) {
                    external.push(request.url());
                }
            });

            await page.goto(application.url);

            await assertMovement(page);

            await new Promise<void>((resolve) => {
                setTimeout(resolve, 3000);
            });

            await assertMovement(page);

            expect(external).toEqual([]);
        });

        test("does not open WebSocket connections", async ({
            page,
        }) => {
            const sockets: string[] = [];

            page.on("websocket", (socket) => {
                sockets.push(socket.url());
            });

            await page.goto(application.url);

            await assertMovement(page);

            await new Promise<void>((resolve) => {
                setTimeout(resolve, 2000);
            });

            expect(sockets).toEqual([]);
        });

        test("continues rendering after losing network connectivity", async ({
            page,
            context,
        }) => {
            const errors: string[] = [];

            page.on("pageerror", (error) => {
                errors.push(error.message);
            });

            await page.goto(application.url);

            await assertMovement(page);

            await context.setOffline(true);

            try {
                await expect.poll(
                    () => page.evaluate(() => navigator.onLine),
                ).toBe(false);

                await assertMovement(page);

                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 2000);
                });

                await assertMovement(page);

                expect(errors).toEqual([]);
            }
            finally {
                await context.setOffline(false);
            }
        });

        test("continues automatically after connectivity is restored", async ({
            page,
            context,
        }) => {
            await page.goto(application.url);

            await assertMovement(page);

            await context.setOffline(true);

            try {
                await expect.poll(
                    () => page.evaluate(() => navigator.onLine),
                ).toBe(false);

                await assertMovement(page);
            }
            finally {
                await context.setOffline(false);
            }

            await expect.poll(
                () => page.evaluate(() => navigator.onLine),
            ).toBe(true);

            await assertMovement(page);

            await expect(
                page.locator("#app canvas"),
            ).toHaveCount(1);
        });

        test("does not create application cookies", async ({
            page,
            context,
        }) => {
            await page.goto(application.url);

            await assertMovement(page);

            expect(await context.cookies()).toEqual([]);

            expect(
                await page.evaluate(() => document.cookie),
            ).toBe("");
        });

        test("does not create unnecessary persistent storage", async ({
            page,
        }) => {
            await page.goto(application.url);

            await assertMovement(page);

            const storage = await page.evaluate(async () => ({
                localStorage: window.localStorage.length,
                sessionStorage: window.sessionStorage.length,
                indexedDatabases:
                    (await indexedDB.databases()).length,
                cacheStorage:
                    (await caches.keys()).length,
                serviceWorkers:
                    (await navigator.serviceWorker
                        .getRegistrations()).length,
            }));

            expect(storage).toEqual({
                localStorage: 0,
                sessionStorage: 0,
                indexedDatabases: 0,
                cacheStorage: 0,
                serviceWorkers: 0,
            });
        });
    });
}
