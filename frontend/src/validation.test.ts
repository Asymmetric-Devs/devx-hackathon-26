import { describe, it, expect } from "vitest";
import { validatePolicyForm } from "./validation";

const ADDR = "addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwq2ytjqp";
const ok = { budgetAda: "100", period: "day" as const, recipients: [ADDR], maxNetworkFeeAda: "2", initialDepositAda: "50" };

describe("validatePolicyForm", () => {
  it("accepts a valid form and converts ADA to lovelace", () => {
    const r = validatePolicyForm(ok);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.policy.budgetLovelace).toBe(100_000_000n);
      expect(r.policy.maxNetworkFeeLovelace).toBe(2_000_000n);
      expect(r.policy.initialDepositLovelace).toBe(50_000_000n);
    }
  });
  it("accepts fractional ADA up to 6 decimals", () => {
    const r = validatePolicyForm({ ...ok, budgetAda: "1.5" });
    expect(r.ok && r.policy.budgetLovelace).toBe(1_500_000n);
  });
  it("rejects non-positive or malformed amounts", () => {
    for (const bad of ["0", "-1", "abc", "", "1.1234567"]) {
      const r = validatePolicyForm({ ...ok, budgetAda: bad });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.budgetAda).toBeDefined();
    }
  });
  it("rejects empty recipient list", () => {
    const r = validatePolicyForm({ ...ok, recipients: [] });
    expect(!r.ok && r.errors.recipients).toBeDefined();
  });
  it("rejects mainnet and malformed addresses", () => {
    for (const bad of ["addr1qxy", "not-an-address", ADDR.slice(0, -3) + "xxx"]) {
      const r = validatePolicyForm({ ...ok, recipients: [ADDR, bad] });
      expect(!r.ok && r.errors.recipients).toMatch(/testnet/i);
    }
  });
  it("rejects a deposit of zero", () => {
    const r = validatePolicyForm({ ...ok, initialDepositAda: "0" });
    expect(!r.ok && r.errors.initialDepositAda).toBeDefined();
  });
});
