import { describe, expect, it, vi } from "vitest";
import { actionToCard, ATTACK_ADDRESS, availability, clearToken, healthPollMs, loadSession, highlightedRule, optionStates, ruleRowOf, rulesOf, parseFundAda, saveSession, SUGGESTIONS, toPolicy, touchesVault, trimHistory, walletNeedAda, type SuggestedPolicy } from "./chat";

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

const suggested: SuggestedPolicy = { budgetAda: 20, period: "day", fundAda: 25, maxNetworkFeeAda: 2, agentFloatAda: 6 };

describe("ways in", () => {
  it("reads which options the server offers, and offers both from an older server", () => {
    expect(optionStates({ llm: true, options: { testVault: { available: false, reason: "No sponsor" }, ownWallet: { available: true } } })).toEqual({
      testVault: { available: false, reason: "No sponsor" },
      ownWallet: { available: true },
    });
    expect(optionStates({ llm: true })).toEqual({ testVault: { available: true }, ownWallet: { available: true } });
    expect(optionStates(null).ownWallet.available).toBe(true);
  });
});

describe("own-wallet vault", () => {
  it("turns the suggested policy into the creation policy with the supplier as the only recipient", () => {
    const p = toPolicy(suggested, "addr_test1supplier", 30);
    expect(p.budgetLovelace).toBe(20_000_000n);
    expect(p.recipients).toEqual(["addr_test1supplier"]);
    expect(p.maxNetworkFeeLovelace).toBe(2_000_000n);
    expect(p.initialDepositLovelace).toBe(30_000_000n);
  });
  it("tells the visitor roughly what the wallet needs", () => {
    expect(walletNeedAda(suggested)).toBe(33);
  });
  it("accepts a fund amount from the budget up to 1000 ADA", () => {
    expect(parseFundAda("25", suggested)).toBe(25);
    expect(parseFundAda("25,5", suggested)).toBe(25.5);
    expect(parseFundAda("19", suggested)).toBeNull();
    expect(parseFundAda("1001", suggested)).toBeNull();
    expect(parseFundAda("abc", suggested)).toBeNull();
  });
  it("remembers the session kind, defaulting to a test vault", () => {
    const mem = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    expect(loadSession()).toBeNull();
    saveSession({ token: "t", kind: "owner" });
    expect(loadSession()).toEqual({ token: "t", kind: "owner" });
    mem.delete("agentvault.chatKind");
    expect(loadSession()).toEqual({ token: "t", kind: "pool" });
    clearToken();
    expect(loadSession()).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("rules of this vault", () => {
  const view = {
    status: "ready" as const, address: "addr_test1v", supplier: "addr_test1s", budgetAda: 20, usedAda: 2, remainingAda: 18, balanceAda: 25,
    periodEndsAt: "2026-01-02T00:00:00.000Z", feeCapAda: 2, accruedFeeAda: 0.05,
    deployment: { policy: { intervalMs: 86_400_000, feeBps: 50, maxNetworkFee: 2_000_000 } } as never,
  };
  it("maps a vault to its four rows", () => {
    expect(rulesOf(view)).toEqual({
      budgetAda: 20, remainingAda: 18, intervalMs: 86_400_000, periodEndsAt: "2026-01-02T00:00:00.000Z",
      supplier: "addr_test1s", feeCapAda: 2, feeBps: 50, accruedFeeAda: 0.05,
    });
  });
  it("falls back to the deployment when the server sends no fee figures", () => {
    const { feeCapAda: _a, accruedFeeAda: _b, ...bare } = view;
    expect(rulesOf(bare)).toMatchObject({ feeCapAda: 2, accruedFeeAda: 0 });
  });
  it("maps a rejection's rule to the row to highlight", () => {
    expect(ruleRowOf("periodLimit")).toBe("budget");
    expect(ruleRowOf("allowList")).toBe("recipient");
    expect(ruleRowOf("feeCap")).toBe("feeCap");
    expect(ruleRowOf("protocolFee")).toBe("protocolFee");
    expect(ruleRowOf("signer")).toBeNull();
    expect(ruleRowOf("unknown")).toBeNull();
  });
  it("highlights the rule of the last blocked payment only", () => {
    const blocked = (rule: string) => ({ kind: "payment" as const, status: "blocked" as const, recipient: "x", lovelace: 1, rule, reason: "" });
    expect(highlightedRule([blocked("allowList"), blocked("periodLimit")])).toBe("budget");
    expect(highlightedRule([{ kind: "status", budgetAda: 1, usedAda: 0, remainingAda: 1, balanceAda: 1, feeCapAda: 1, accruedFeeAda: 0 }])).toBeNull();
  });
});
