import { defineConfig } from "vitest/config";

// The devnet e2e files share one faucet and one chain: two of them topping up
// at once make the faucet fail ("Topup failed"), so run test files one at a time.
export default defineConfig({ test: { fileParallelism: false } });
