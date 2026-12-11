import { describe, expect, it } from "vitest";
import { actionToCard, ATTACK_ADDRESS, availability, healthPollMs, SUGGESTIONS, touchesVault, trimHistory } from "./chat";

describe("actionToCard", () => {
  it("accepted payment links to Cardanoscan", () => {
    const c = actionToCard({ kind: "payment", status: "accepted", recipient: "addr_test1abcdefghijklmnopqrstuvwxyz", lovelace: 2_000_000, txHash: "ab", explorerUrl: "https://preprod.cardanoscan.io/transaction/ab" });
    expect(c.tone).toBe("accepted");
    expect(c.badge).toBe("ACCEPTED");
    expect(c.lines[0]).toContain("2 ADA");
    expect(c.link?.href).toContain("cardanoscan");
  });
  it("blocked payment shows the rule and reason", () => {
    const c = actionToCard({ kind: "payment", status: "blocked", recipient: ATTACK_ADDRESS, lovelace: 50_000_000, rule: "allowList", reason: "recipient is not on the vault's allow list" });
    expect(c.tone).toBe("blocked");
    expect(c.badge).toBe("BLOCKED BY CARDANO");
    expect(c.lines).toContain("Rule: Allow list");
    expect(c.lines).toContain("recipient is not on the vault's allow list");
    expect(c.link).toBeUndefined();
  });
  it("status card summarizes the budget", () => {
    const c = actionToCard({ kind: "status", budgetAda: 20, usedAda: 2, remainingAda: 18, balanceAda: 25, feeCapAda: 2, accruedFeeAda: 0 });
    expect(c.tone).toBe("info");
    expect(c.lines[0]).toContain("18 ADA left");
  });
  it("only payments refresh the vault card", () => {
    expect(touchesVault([{ kind: "status", budgetAda: 1, usedAda: 0, remainingAda: 1, balanceAda: 1, feeCapAda: 1, accruedFeeAda: 0 }])).toBe(false);
    expect(touchesVault([{ kind: "payment", status: "blocked", recipient: "x", lovelace: 1, rule: "r", reason: "x" }])).toBe(true);
  });
});

describe("availability", () => {
  it("is offline without a URL, when unreachable, or without a key", () => {
    expect(availability("", { llm: true })).toBe("offline");
    expect(availability("http://x", "unreachable")).toBe("offline");
    expect(availability("http://x", { llm: false })).toBe("offline");
  });
  it("is checking before the first answer and online with a key", () => {
    expect(availability("http://x", null)).toBe("checking");
    expect(availability("http://x", { llm: true })).toBe("online");
  });
  it("re-polls faster while offline", () => {
    expect(healthPollMs("offline")).toBeLessThan(healthPollMs("online"));
  });
});

describe("chat input", () => {
  it("the attack chip carries the fixed address", () => {
    expect(SUGGESTIONS[1]).toContain(ATTACK_ADDRESS);
  });
  it("trims history to a user-first window", () => {
    const m = Array.from({ length: 30 }, (_, i) => ({ role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", content: "x".repeat(3000) }));
    const t = trimHistory(m);
    expect(t.length).toBeLessThanOrEqual(20);
    expect(t[0]!.role).toBe("user");
    expect(t[0]!.content.length).toBe(2000);
  });
});
