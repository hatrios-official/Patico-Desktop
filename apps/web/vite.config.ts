import { defineConfig } from "vite";

export default defineConfig({
    base: "./",

    server: {
        host: "0.0.0.0",
        port: 18601,
        strictPort: true
    },

    preview: {
        host: "0.0.0.0",
        port: 18603,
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
