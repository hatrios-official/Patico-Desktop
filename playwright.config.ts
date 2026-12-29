import { defineConfig } from "@playwright/test";

export default defineConfig({
    testDir: "./tests/e2e",
    testMatch: "**/*.spec.ts",

    fullyParallel: true,
    forbidOnly: Boolean(process.env.CI),

    retries: process.env.CI ? 2 : 0,
    workers: 2,

    timeout: 30000,

    expect: {
        timeout: 5000,
    },

    outputDir: "./test-results/playwright",

    reporter: [
        ["list"],
        [
            "html",
            {
                outputFolder: "playwright-report",
                open: "never",
            },
        ],
        [
            "json",
            {
                outputFile:
                    "test-results/playwright-results.json",
            },
        ],
    ],

    use: {
        headless: true,

        viewport: {
            width: 1280,
            height: 720,
        },

        deviceScaleFactor: 1,

        screenshot: "only-on-failure",
        trace: "retain-on-failure",
        video: "off",

        actionTimeout: 10000,
        navigationTimeout: 15000,
    },

    webServer: [
        {
            command:
                "npm run preview --workspace @patico/web -- --host 127.0.0.1 --port 18603 --strictPort",
            url: "http://127.0.0.1:18603/",
            reuseExistingServer: false,
            timeout: 30000,
            stdout: "ignore",
            stderr: "pipe",
        },
        {
            command:
                "npm run preview --workspace @patico/desktop -- --host 127.0.0.1 --port 18604 --strictPort",
            url: "http://127.0.0.1:18604/",
            reuseExistingServer: false,
            timeout: 30000,
            stdout: "ignore",
            stderr: "pipe",
        },
    ],

    projects: [
        {
            name: "chromium",
            use: {
                browserName: "chromium",
            },
        },
    ],
});
