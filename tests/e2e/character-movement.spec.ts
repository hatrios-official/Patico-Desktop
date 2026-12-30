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

async function readFrame(
    page: Page,
    duckOnly = false,
): Promise<CharacterFrame> {
    return page.locator("#app canvas").evaluate(
        (canvas: HTMLCanvasElement, duckOnly: boolean) => {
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

                if (duckOnly && (pixels[index] !== 255 || pixels[index - 3] !== 249 || pixels[index - 2] !== 201 || pixels[index - 1] !== 78)) {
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
        duckOnly,
    );
}

test.describe("Web ecosystem movement", () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.clock.install();
        await page.addInitScript(() => { Math.random = () => 0.25; });
        await page.goto("http://127.0.0.1:18603/");
        await expect(page.locator("#app canvas")).toHaveCount(1);
        await page.clock.runFor(2300);
    });

    async function pair(page: Page) {
        const first = await readFrame(page, true);
        await page.clock.runFor(500);
        const second = await readFrame(page, true);
        expect(first.visiblePixels).toBeGreaterThan(0);
        expect(second.visiblePixels).toBeGreaterThan(0);
        return { first, second };
    }

    test("moves automatically without user input", async ({ page }) => {
        const { first, second } = await pair(page);
        expect(second.minX).not.toBe(first.minX);
    });
    test("enters from the selected left edge", async ({ page }) => {
        const { first, second } = await pair(page);
        expect(first.minX).toBeLessThan(80);
        expect(second.minX).toBeGreaterThan(first.minX);
    });
    test("maintains the duck walking speed", async ({ page }) => {
        const { first, second } = await pair(page);
        const speed = (second.minX - first.minX) / ((second.time - first.time) / 1000);
        expect(speed).toBeGreaterThanOrEqual(15);
        expect(speed).toBeLessThanOrEqual(42);
    });
    test("enters near the lower viewport boundary", async ({ page }) => {
        const { first, second } = await pair(page);
        for (const frame of [first, second]) {
            expect(frame.minY).toBeGreaterThanOrEqual(frame.height - 80);
            expect(frame.maxY).toBeLessThan(frame.height);
        }
    });
    test("preserves continuity across consecutive samples", async ({ page }) => {
        let previous = await readFrame(page, true);
        for (let i = 0; i < 5; i++) {
            await page.clock.runFor(100);
            const current = await readFrame(page, true);
            expect(current.visiblePixels).toBeGreaterThan(0);
            expect(current.minX - previous.minX).toBeGreaterThanOrEqual(0);
            expect(current.minX - previous.minX).toBeLessThanOrEqual(8);
            previous = current;
        }
    });
    test("clears pixels from vacated positions", async ({ page }) => {
        const { first, second } = await pair(page);
        expect(second.minX).toBeGreaterThan(first.minX);
        const remaining = await page.locator("#app canvas").evaluate((canvas: HTMLCanvasElement, x) => {
            const pixels = canvas.getContext("2d")!.getImageData(x, 0, 1, canvas.height).data;
            return pixels.some((value, index) => index % 4 === 3 && value === 255 && pixels[index - 3] === 249 && pixels[index - 2] === 201 && pixels[index - 1] === 78);
        }, first.minX);
        expect(remaining).toBe(false);
    });
    test("restarts movement automatically after reload", async ({ page }) => {
        await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
        const saved = await page.evaluate(() => localStorage.getItem("patico.web.ecosystem.v1"));
        expect(saved).not.toBeNull();
        expect((await page.reload())?.status()).toBe(200);
        await page.clock.runFor(2300);
        const { first, second } = await pair(page);
        expect(second.minX).not.toBe(first.minX);
    });
    test("continues rendering during five seconds", async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        const positions = new Set<string>();
        for (let i = 0; i < 10; i++) {
            await page.clock.runFor(500);
            const frame = await readFrame(page, true);
            expect(frame.visiblePixels).toBeGreaterThan(0);
            positions.add(`${frame.minX},${frame.maxX},${frame.visiblePixels}`);
        }
        expect(positions.size).toBeGreaterThanOrEqual(6);
        expect(errors).toEqual([]);
        await expect(page.locator("#app canvas")).toHaveCount(1);
    });
});


// The autonomous desktop ecosystem is not the single-sprite web prototype.
// A controlled clock and random source isolate its first duck before later arrivals.
test.describe("Desktop ecosystem movement", () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.clock.install();
        await page.addInitScript(() => { Math.random = () => 0.25; });
        await page.goto("http://127.0.0.1:18604/");
        await expect(page.locator("#app canvas")).toHaveCount(1);
        await page.clock.runFor(2300);
    });

    async function pair(page: Page) {
        const first = await readFrame(page, true);
        await page.clock.runFor(500);
        const second = await readFrame(page, true);
        expect(first.visiblePixels).toBeGreaterThan(0);
        expect(second.visiblePixels).toBeGreaterThan(0);
        return { first, second };
    }

    test("moves automatically without user input", async ({ page }) => {
        const { first, second } = await pair(page);
        expect(second.minX).not.toBe(first.minX);
    });
    test("enters from the selected left edge", async ({ page }) => {
        const { first, second } = await pair(page);
        expect(first.minX).toBeLessThan(80);
        expect(second.minX).toBeGreaterThan(first.minX);
    });
    test("maintains the duck walking speed", async ({ page }) => {
        const { first, second } = await pair(page);
        const speed = (second.minX - first.minX) / ((second.time - first.time) / 1000);
        expect(speed).toBeGreaterThanOrEqual(15);
        expect(speed).toBeLessThanOrEqual(42);
    });
    test("enters near the lower viewport boundary", async ({ page }) => {
        const { first, second } = await pair(page);
        for (const frame of [first, second]) {
            expect(frame.minY).toBeGreaterThanOrEqual(frame.height - 80);
            expect(frame.maxY).toBeLessThan(frame.height);
        }
    });
    test("preserves continuity across consecutive samples", async ({ page }) => {
        let previous = await readFrame(page, true);
        for (let i = 0; i < 5; i++) {
            await page.clock.runFor(100);
            const current = await readFrame(page, true);
            expect(current.visiblePixels).toBeGreaterThan(0);
            expect(current.minX - previous.minX).toBeGreaterThanOrEqual(0);
            expect(current.minX - previous.minX).toBeLessThanOrEqual(8);
            previous = current;
        }
    });
    test("clears pixels from vacated positions", async ({ page }) => {
        const { first, second } = await pair(page);
        expect(second.minX).toBeGreaterThan(first.minX);
        const remaining = await page.locator("#app canvas").evaluate((canvas: HTMLCanvasElement, x) => {
            const pixels = canvas.getContext("2d")!.getImageData(x, 0, 1, canvas.height).data;
            return pixels.some((value, index) => index % 4 === 3 && value === 255 && pixels[index - 3] === 249 && pixels[index - 2] === 201 && pixels[index - 1] === 78);
        }, first.minX);
        expect(remaining).toBe(false);
    });
    test("restarts movement automatically after reload", async ({ page }) => {
        expect((await page.reload())?.status()).toBe(200);
        await page.clock.runFor(2300);
        const { first, second } = await pair(page);
        expect(second.minX).toBeGreaterThan(first.minX);
    });
    test("continues rendering during five seconds", async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        const positions = new Set<string>();
        for (let i = 0; i < 10; i++) {
            await page.clock.runFor(500);
            const frame = await readFrame(page, true);
            expect(frame.visiblePixels).toBeGreaterThan(0);
            positions.add(`${frame.minX},${frame.maxX},${frame.visiblePixels}`);
        }
        expect(positions.size).toBeGreaterThanOrEqual(6);
        expect(errors).toEqual([]);
        await expect(page.locator("#app canvas")).toHaveCount(1);
    });
});
