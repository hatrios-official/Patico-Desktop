import { test, expect, type Page } from "@playwright/test";

const url = "http://127.0.0.1:18603/";
const key = "patico.web.ecosystem.v1";
const backup = `${key}.backup`;

async function save(page: Page) {
    await page.evaluate(() => {
        window.dispatchEvent(new Event("pagehide"));
    });
}

async function read(page: Page, name = key) {
    return page.evaluate((k) => {
        const value = localStorage.getItem(k);
        return value === null ? null : JSON.parse(value);
    }, name);
}

async function start(page: Page) {
    await page.clock.install();
    await page.goto(url);
    await page.clock.runFor(8000);
}

test.describe("Web ecosystem persistence", () => {
    test("saves valid state on suspension", async ({ page }) => {
        await start(page);
        await save(page);
        const state = await read(page);
        expect(state.version).toBe(1);
        expect(state.elapsed).toBeGreaterThan(0);
        expect(state.actors.length).toBeGreaterThan(0);
        expect(state.houses).toHaveLength(2);
    });

    test("creates a recoverable backup", async ({ page }) => {
        await start(page);
        await save(page);
        expect(await read(page, backup)).toEqual(await read(page));
    });

    test("restores accumulated time after reload", async ({ page }) => {
        await start(page);
        await save(page);
        const before = await read(page);
        await page.reload();
        await page.clock.runFor(1000);
        await save(page);
        const after = await read(page);
        expect(after.elapsed).toBeGreaterThan(before.elapsed);
        expect(after.serial).toBeGreaterThanOrEqual(before.serial);
    });

    test("recovers from corrupted primary storage", async ({ page }) => {
        await start(page);
        await save(page);
        const before = await read(page, backup);
        await page.evaluate((k) => {
            localStorage.setItem(k, "{invalid");
        }, key);
        await page.reload();
        await page.clock.runFor(1000);
        await save(page);
        const after = await read(page);
        expect(after.version).toBe(1);
        expect(after.elapsed).toBeGreaterThan(before.elapsed);
    });

    test("recovers when both stored copies are invalid", async ({ page }) => {
        await page.addInitScript(({ key, backup }) => {
            localStorage.setItem(key, "{invalid");
            localStorage.setItem(backup, "{invalid");
        }, { key, backup });
        await start(page);
        await save(page);
        expect((await read(page)).version).toBe(1);
        expect((await read(page, backup)).version).toBe(1);
    });

    test("saves periodically without suspension", async ({ page }) => {
        await start(page);
        await page.clock.runFor(9000);
        const state = await read(page);
        expect(state.version).toBe(1);
        expect(state.elapsed).toBeGreaterThanOrEqual(14);
    });
});