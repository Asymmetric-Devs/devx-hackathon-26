import { describe, it, expect } from "vitest";
import { ada, adaShort, barMath, explainRejection, formatCountdown, secondsUntil, toVaultPolicy, DAY_MS } from "./logic";

describe("ada", () => {
  it("formats lovelace", () => {
    expect(ada(1_500_000n)).toBe("1.5");
    expect(ada(2_000_000)).toBe("2");
    expect(ada(1n)).toBe("0.000001");
  });
});

describe("barMath", () => {
  it("computes used/remaining", () => {
    expect(barMath(25n, 100n)).toEqual({ pct: 25, used: 25n, remaining: 75n, over: false });
  });
  it("clamps at 100 and flags over", () => {
    const b = barMath(150n, 100n);
    expect(b.pct).toBe(100);
    expect(b.remaining).toBe(0n);
    expect(b.over).toBe(true);
  });
  it("handles a zero total", () => {
    expect(barMath(0n, 0n).pct).toBe(0);
  });
});

describe("countdown", () => {
  it("never goes negative", () => expect(secondsUntil(1000, 5000)).toBe(0));
  it("rounds up", () => expect(secondsUntil(61_001, 0)).toBe(62));
  it("formats m:ss", () => expect(formatCountdown(65)).toBe("1:05"));
});

describe("toVaultPolicy", () => {
  it("maps the UI policy", () => {
    const p = toVaultPolicy({
      budgetLovelace: 100_000_000n, period: "week", recipients: ["a"],
      maxNetworkFeeLovelace: 2_000_000n, initialDepositLovelace: 5n,
    });
    expect(p.budgetLovelace).toBe(100_000_000);
    expect(p.intervalMs).toBe(7 * DAY_MS);
    expect(p.allowedRecipients).toEqual(["a"]);
    expect(p.feeBps).toBeGreaterThan(0);
  });
});

describe("explainRejection", () => {
  it("names the allow list from the trace", () => {
    expect(explainRejection(new Error("script failed: recipient not in allow list"))).toMatch(/allow list/);
  });
  it("names the period limit from the trace", () => {
    expect(explainRejection(new Error("Spending limit exceeded for period"))).toMatch(/spending limit/);
  });
  it("falls back to the attack kind on a bare evaluation error", () => {
    const e = new Error("Script evaluation failed for redeemer spend:0");
    expect(explainRejection(e, "recipient")).toMatch(/allow list/);
    expect(explainRejection(e, "budget")).toMatch(/spending limit/);
  });
  it("keeps a generic evaluation failure readable", () => {
    expect(explainRejection(new Error("script evaluation failed"))).toMatch(/^Rejected on-chain/);
  });
  it("passes non-script errors through, truncated", () => {
    expect(explainRejection("network down")).toBe("network down");
    expect(explainRejection("x".repeat(500)).length).toBeLessThan(310);
  });
});

describe("adaShort", () => {
  it("rounds to two decimals and drops trailing zeros", () => {
    expect(adaShort(11_588_558n)).toBe("11.59");
    expect(adaShort(50_000_000)).toBe("50");
    expect(adaShort(28_972n)).toBe("0.03");
  });
});
