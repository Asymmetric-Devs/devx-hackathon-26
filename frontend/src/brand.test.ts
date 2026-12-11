import { describe, it, expect } from "vitest";
import { policySummary, ruleRows, rulesLine } from "./insight";

const policy = {
  budgetLovelace: 50_000_000, intervalMs: 86_400_000, allowedRecipients: ["addr_a"],
  maxNetworkFee: 2_000_000, feeBps: 25, maxAccrued: 2_000_000,
} as never;

describe("rules copy", () => {
  it("renders the one-line rules", () => {
    expect(rulesLine(policy)).toBe("50 ADA/day · 1 recipient · fee cap 2 ADA · 0.25% protocol fee");
  });
  it("renders rule rows", () => {
    expect(ruleRows(policy).map((r) => r.value)).toEqual(["50 ADA per day", "1 approved address", "2 ADA", "0.25%"]);
  });
  it("summarises a form in plain words", () => {
    const s = policySummary({ budgetAda: "50", period: "day", recipients: ["a"], maxNetworkFeeAda: "2", initialDepositAda: "100" });
    expect(s).toContain("up to 50 ADA per day, only to 1 address");
    expect(policySummary({ budgetAda: "5", period: "week", recipients: [], maxNetworkFeeAda: "2", initialDepositAda: "1" })).toContain("to no address yet");
  });
});
