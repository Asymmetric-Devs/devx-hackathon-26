import { describe, it, expect } from "vitest";
import {
  blockedSpender, describeTx, labelAddress, policyChips, timeUntilReset, SPENDER_REASONS,
  type TxLike,
} from "./insight";

const hashes = { periodLimit: "bb", allowList: "aa", feeCap: "dd", protocolFee: "cc" };
// Withdrawals are redeemed in ascending script-hash order: aa(allowList) bb(periodLimit) cc(protocolFee) dd(feeCap)

describe("blockedSpender", () => {
  it("maps a structured failure to the spender by sorted withdrawal index", () => {
    const e = Object.assign(new Error("eval"), { name: "ScriptEvaluationError", failures: [{ tag: "reward", index: 1, message: "", logs: [] }] });
    expect(blockedSpender(e, hashes)).toBe("periodLimit");
  });
  it("maps Reward[n] in the message", () => {
    expect(blockedSpender(new Error("Script failed: Reward[0] error"), hashes)).toBe("allowList");
    expect(blockedSpender(new Error("redeemer Reward[3]"), hashes)).toBe("feeCap");
  });
  it("maps a script hash found in the message", () => {
    expect(blockedSpender(new Error("script cc failed"), hashes)).toBe("protocolFee");
  });
  it("ignores spend failures and unknown errors", () => {
    expect(blockedSpender(new Error("Spend[0] failed"), hashes)).toBeNull();
    expect(blockedSpender(new Error("boom"), hashes)).toBeNull();
  });
  it("has a plain reason for every spender", () => {
    expect(SPENDER_REASONS.allowList).toMatch(/allow list/);
    expect(SPENDER_REASONS.periodLimit).toMatch(/budget/);
    expect(SPENDER_REASONS.feeCap).toMatch(/network fee/);
    expect(SPENDER_REASONS.protocolFee).toMatch(/protocol fee/);
  });
});

describe("timeUntilReset", () => {
  const H = 3600_000;
  it("formats hours and minutes", () => expect(timeUntilReset(5 * H + 12 * 60_000, 0)).toBe("5h 12m"));
  it("formats minutes only", () => expect(timeUntilReset(12 * 60_000, 0)).toBe("12m"));
  it("handles under a minute and past", () => {
    expect(timeUntilReset(30_000, 0)).toBe("under 1m");
    expect(timeUntilReset(0, 5)).toBe("now");
  });
  it("uses days for long periods", () => expect(timeUntilReset(50 * H, 0)).toBe("2d 2h"));
});

describe("labelAddress", () => {
  const labels = { addr_test1abc: "Supplier" };
  it("names known addresses", () => expect(labelAddress("addr_test1abc", labels)).toBe("Supplier"));
  it("shortens unknown", () => expect(labelAddress("addr_test1" + "x".repeat(60), labels)).toMatch(/^addr_test1x+\.\.\.x{6}$/));
});

describe("policyChips", () => {
  it("renders readable rules", () => {
    const chips = policyChips({
      budgetLovelace: 50_000_000, intervalMs: 86_400_000, allowedRecipients: ["a"],
      maxNetworkFee: 2_000_000, feeBps: 25, maxAccrued: 2_000_000,
    });
    expect(chips).toEqual([
      "Max 50 ADA per day", "Only pays 1 approved address", "Network fee up to 2 ADA", "0.25% protocol fee",
    ]);
  });
  it("pluralises and handles weeks", () => {
    const chips = policyChips({
      budgetLovelace: 1_500_000, intervalMs: 7 * 86_400_000, allowedRecipients: ["a", "b"],
      maxNetworkFee: 1_000_000, feeBps: 100, maxAccrued: 1,
    });
    expect(chips[0]).toBe("Max 1.5 ADA per week");
    expect(chips[1]).toBe("Only pays 2 approved addresses");
    expect(chips[3]).toBe("1% protocol fee");
  });
});

describe("describeTx", () => {
  const ctx = { vault: "V", labels: { S: "Supplier", T: "Treasury", A: "Agent" }, recipients: ["S"], treasury: "T" };
  const out = (address: string, q: number) => ({ output: { address, amount: [{ unit: "lovelace", quantity: String(q) }] } });
  it("summarises a payment with a fee", () => {
    const tx: TxLike = { outputs: [out("S", 2_000_000), out("T", 5_000), out("V", 40_000_000)] };
    expect(describeTx(tx, ctx)).toEqual({ kind: "payment", title: "Paid 2 ADA to Supplier", to: "Supplier", lovelace: 2_000_000n, feeLovelace: 5_000n });
  });
  it("summarises a fee settlement", () => {
    const tx: TxLike = { outputs: [out("S", 1_000_000), out("T", 100_000), out("V", 1)] };
    expect(describeTx(tx, ctx).feeLovelace).toBe(100_000n);
  });
  it("falls back to a vault update", () => {
    expect(describeTx({ outputs: [out("V", 9)] }, ctx).kind).toBe("vault");
  });
  it("accepts bare outputs too", () => {
    const tx: TxLike = { outputs: [{ address: "S", amount: [{ unit: "lovelace", quantity: "3000000" }] }] };
    expect(describeTx(tx, ctx).title).toBe("Paid 3 ADA to Supplier");
  });
  it("flags a failed script", () => {
    expect(describeTx({ outputs: [], validContract: false }, ctx).kind).toBe("failed");
  });
});
