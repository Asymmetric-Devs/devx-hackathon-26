/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig({
  plugins: [react(), nodePolyfills({ include: ["buffer", "process", "stream", "util", "crypto", "vm"], globals: { Buffer: true, process: true } })],
  test: { environment: "jsdom" },
});
