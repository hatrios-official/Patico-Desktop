import {
    test,
    expect,
} from "@playwright/test";

test.describe("E2E infrastructure", () => {
    test("uses the configured browser", async ({
        browserName,
    }) => {
        expect(browserName).toBe("chromium");
    });

    test("uses the configured viewport", async ({
        page,
    }) => {
        expect(page.viewportSize()).toEqual({
            width: 1280,
            height: 720,
        });
    });

    test("uses the configured device scale factor", async ({
        page,
    }) => {
        const ratio = await page.evaluate(
            () => window.devicePixelRatio,
        );

        expect(ratio).toBe(1);
    });

    test("executes a local DOM document", async ({
        page,
    }) => {
        await page.setContent(`
            <main id="patico-test">
                Patico Desktop
            </main>
        `);

        await expect(
            page.locator("#patico-test"),
        ).toHaveText("Patico Desktop");

        expect(page.url()).toBe("about:blank");
    });

    test("executes JavaScript in the browser", async ({
        page,
    }) => {
        const result = await page.evaluate(
            () => 6 * 7,
        );

        expect(result).toBe(42);
    });

    test("isolates independent browser contexts", async ({
        browser,
    }) => {
        const first = await browser.newContext();
        const second = await browser.newContext();

        try {
            const firstPage = await first.newPage();
            const secondPage = await second.newPage();

            await firstPage.setContent(
                "<main>First context</main>",
            );

            await secondPage.setContent(
                "<main>Second context</main>",
            );

            await expect(
                firstPage.locator("main"),
            ).toHaveText("First context");

            await expect(
                secondPage.locator("main"),
            ).toHaveText("Second context");

            expect(firstPage.context()).not.toBe(
                secondPage.context(),
            );
        }
        finally {
            await first.close();
            await second.close();
        }
    });

    test("captures browser screenshots", async ({
        page,
    }) => {
        await page.setContent(
            "<main>Patico Desktop</main>",
        );

        const screenshot = await page.screenshot();

        expect(screenshot.length).toBeGreaterThan(8);

        expect(
            screenshot.subarray(0, 8).toString("hex"),
        ).toBe("89504e470d0a1a0a");
    });

    test("provides animation frame scheduling", async ({
        page,
    }) => {
        const timestamps = await page.evaluate(
            () => new Promise<number[]>((resolve) => {
                const values: number[] = [];

                function frame(timestamp: number): void {
                    values.push(timestamp);

                    if (values.length === 3) {
                        resolve(values);
                        return;
                    }

                    requestAnimationFrame(frame);
                }

                requestAnimationFrame(frame);
            }),
        );

        expect(timestamps).toHaveLength(3);

        expect(
            timestamps.every(
                (value, index) =>
                    index === 0 ||
                    value > (timestamps[index - 1] ?? 0),
            ),
        ).toBe(true);
    });
});
