import { describe, expect, it } from "vitest";

import { DEFAULT_DEMO, explorerTxUrl, formatAda, parseDemoArgs, planDemo, randomPurchase } from "./demo-plan.js";
import { explainRejection, spenderAtRewardIndex } from "./reasons.js";

const hashes = { periodLimit: "bb", allowList: "dd", feeCap: "cc", protocolFee: "aa" };
const evalError = (purpose: string) =>
  new Error(`withdrawal: script evaluation failed: ${purpose} failed: Error evaluated`);

describe("planDemo", () => {
  it("attacks on the 3rd of 4 iterations by default", () => {
    expect(planDemo(DEFAULT_DEMO)).toEqual(["buy", "buy", "attack", "buy"]);
  });
  it("adds an overspend attempt after the attack, and can disable the attack", () => {
    expect(planDemo({ ...DEFAULT_DEMO, overspend: true })).toEqual(["buy", "buy", "attack", "overspend"]);
    expect(planDemo({ ...DEFAULT_DEMO, attackAt: 0, steps: 2 })).toEqual(["buy", "buy"]);
  });
});

describe("parseDemoArgs", () => {
  it("reads key=value options and the overspend flag", () => {
    expect(parseDemoArgs(["steps=6", "interval=0", "attack-at=2", "--overspend"])).toEqual({
      steps: 6,
      intervalMs: 0,
      attackAt: 2,
      overspend: true,
    });
  });
  it("rejects bad input", () => {
    expect(() => parseDemoArgs(["steps=0"])).toThrow();
    expect(() => parseDemoArgs(["bogus=1"])).toThrow();
  });
});

describe("helpers", () => {
  it("buys 1-3 ADA", () => {
    for (const r of [0, 0.3, 0.99]) {
      const v = randomPurchase(() => r);
      expect(v).toBeGreaterThanOrEqual(1_000_000);
      expect(v).toBeLessThanOrEqual(3_000_000);
    }
  });
  it("formats ADA and explorer links", () => {
    expect(formatAda(2_500_000)).toBe("2.50 ADA");
    expect(formatAda(3_000_000)).toBe("3 ADA");
    expect(explorerTxUrl("preprod", "ab")).toBe("https://preprod.cardanoscan.io/transaction/ab");
    expect(explorerTxUrl("mainnet", "ab")).toBe("https://cardanoscan.io/transaction/ab");
    expect(explorerTxUrl("devnet", "ab")).toBeUndefined();
  });
});

describe("explainRejection", () => {
  it("maps Reward[n] to the n-th spender by script hash", () => {
    expect(spenderAtRewardIndex(0, hashes)).toBe("protocolFee");
    expect(spenderAtRewardIndex(1, hashes)).toBe("periodLimit");
    expect(spenderAtRewardIndex(2, hashes)).toBe("feeCap");
    expect(spenderAtRewardIndex(3, hashes)).toBe("allowList");
    expect(spenderAtRewardIndex(4, hashes)).toBeUndefined();
  });
  it("explains each rule in plain words", () => {
    const vault = { spenderHashes: hashes };
    expect(explainRejection(evalError("Reward[3]"), vault)).toMatchObject({ rule: "allowList" });
    expect(explainRejection(evalError("Reward[1]"), vault).reason).toMatch(/budget/);
    expect(explainRejection(evalError("Reward[2]"), vault).reason).toMatch(/fee cap/);
    expect(explainRejection(evalError("Spend[0]"), vault)).toMatchObject({ rule: "signer" });
    expect(explainRejection(new Error("network down"), vault)).toEqual({ rule: "unknown", reason: "network down" });
  });
});
