/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig({
  plugins: [react(), nodePolyfills({ include: ["buffer", "process", "stream", "util", "crypto", "vm"], globals: { Buffer: true, process: true } })],
  resolve: {
    alias: {
      // The off-chain library is consumed from source (browser-safe by design). Its
      // bare imports must resolve to the frontend's copies, since off-chain/ has no
      // node_modules of its own in every checkout.
      "@agentvault/off-chain": fileURLToPath(new URL("../off-chain/src/index.ts", import.meta.url)),
      "@contracts-library/meshjs": fileURLToPath(new URL("./node_modules/@contracts-library/meshjs", import.meta.url)),
      "@meshsdk/core": fileURLToPath(new URL("./node_modules/@meshsdk/core", import.meta.url)),
    },
  },
  server: { fs: { allow: [".."] } },
  test: { environment: "jsdom" },
});
