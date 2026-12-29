import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        name: "patico-desktop",
        environment: "node",
        globals: false,
        include: [
            "tests/unit/**/*.test.ts",
            "tests/integration/**/*.test.ts",
        ],
        exclude: [
            "**/node_modules/**",
            "**/dist/**",
            "**/target/**",
            "tests/e2e/**",
            "tests/performance/**",
        ],
        isolate: true,
        clearMocks: true,
        restoreMocks: true,
        unstubGlobals: true,
        unstubEnvs: true,
        testTimeout: 10000,
        hookTimeout: 10000,
        maxWorkers: 4,
        passWithNoTests: false,
        reporters: ["default"],
        coverage: {
            provider: "v8",
            enabled: false,
            reportsDirectory: "./coverage",
            reporter: ["text", "html", "json-summary"],
            include: [
                "packages/*/src/**/*.ts",
            ],
            exclude: [
                "**/*.d.ts",
                "**/*.test.ts",
            ],
            clean: true,
        },
    },
});
