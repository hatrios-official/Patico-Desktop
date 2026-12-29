import { defineConfig } from "vite";

export default defineConfig({
    base: "./",
    clearScreen: false,

    server: {
        host: "127.0.0.1",
        port: 18602,
        strictPort: true
    },

    preview: {
        host: "127.0.0.1",
        port: 18604,
        strictPort: true
    },

    build: {
        target: "es2022",
        outDir: "dist",
        emptyOutDir: true,
        sourcemap: false,
        assetsInlineLimit: 0
    }
});
