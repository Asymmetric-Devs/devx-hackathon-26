import { describe, it, expect } from "vitest";
import { HERO_SCENARIOS, RULE_LAMP, budgetSteps, demoStats, motionMode, newRowIds, prefersReducedMotion, typedSlice } from "./logic";
import type { ActivityItem } from "../vaultService";

const mm = (matches: boolean) => ({ matchMedia: (q: string) => ({ matches: matches && q.includes("reduce") }) }) as never;

describe("reduced motion", () => {
  it("reads the system preference", () => {
    expect(prefersReducedMotion(mm(true))).toBe(true);
    expect(prefersReducedMotion(mm(false))).toBe(false);
  });
  it("defaults to motion when matchMedia is missing", () => expect(prefersReducedMotion({} as never)).toBe(false));
  it("picks the static state when reduced", () => {
    expect(motionMode(true)).toBe("static");
    expect(motionMode(false)).toBe("animated");
  });
});

describe("budgetSteps", () => {
  it("fills the budget and blocks the payment that would cross it", () => {
    const s = budgetSteps(20, [2, 5, 8, 5, 3]);
    expect(s.map((x) => x.total)).toEqual([2, 7, 15, 20, 20]);
    expect(s.map((x) => x.status)).toEqual(["accepted", "accepted", "accepted", "accepted", "blocked"]);
  });
  it("accepts a payment that lands exactly on the limit", () => {
    expect(budgetSteps(10, [10])[0]!.status).toBe("accepted");
  });
  it("keeps accepting a smaller payment after a blocked one", () => {
    expect(budgetSteps(10, [8, 5, 2]).map((x) => x.status)).toEqual(["accepted", "blocked", "accepted"]);
  });
});

describe("demoStats", () => {
  const item = (summary: ActivityItem["summary"]): ActivityItem => ({ txHash: "h", summary });
  it("is null until activity is loaded", () => expect(demoStats(null)).toBeNull());
  it("counts real payments, blocked attempts and ADA moved", () => {
    const s = demoStats([
      item({ kind: "payment", title: "", to: "Supplier", lovelace: 2_000_000n, feeLovelace: 5_000n }),
      item({ kind: "payment", title: "", to: "Supplier", lovelace: 3_000_000n, feeLovelace: 5_000n }),
      item({ kind: "payment", title: "", lovelace: 0n, feeLovelace: 9_000n }),
      item({ kind: "failed", title: "", lovelace: 0n, feeLovelace: 0n }),
      item({ kind: "vault", title: "", lovelace: 0n, feeLovelace: 0n }),
      item(null),
    ]);
    expect(s).toEqual({ accepted: 2, blocked: 1, moved: 5_000_000n, sample: 6 });
  });
});

describe("typedSlice", () => {
  it("splits typed from remaining and clamps", () => {
    expect(typedSlice("abcd", 2)).toEqual(["ab", "cd"]);
    expect(typedSlice("abcd", -3)).toEqual(["", "abcd"]);
    expect(typedSlice("abcd", 99)).toEqual(["abcd", ""]);
    expect(typedSlice("abcd", 1.9)).toEqual(["a", "bcd"]);
  });
});

describe("newRowIds", () => {
  it("is empty on the first load, then lists only the ids not seen before", () => {
    expect(newRowIds(null, ["a", "b"])).toEqual([]);
    expect(newRowIds(new Set(["a", "b"]), ["c", "a", "b", "d"])).toEqual(["c", "d"]);
  });
});

describe("hero scenario", () => {
  it("shows both outcomes and every blocking rule", () => {
    const rules = HERO_SCENARIOS.filter((s) => s.verdict === "block").map((s) => s.rule);
    expect(new Set(rules)).toEqual(new Set(["allow", "budget", "fee"]));
    expect(HERO_SCENARIOS.some((s) => s.verdict === "pass")).toBe(true);
    for (const r of rules) expect(RULE_LAMP[r!]).toBeGreaterThanOrEqual(0);
  });
});
