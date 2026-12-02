import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  root: resolve(import.meta.dirname),
  base: "./",
  plugins: [react()],
  resolve: {
    alias: {
      "@belfry": resolve(import.meta.dirname, "../src"),
    },
  },
  server: {
    port: 1425,
    fs: {
      allow: [resolve(import.meta.dirname, "..")],
    },
  },
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
  },
});
