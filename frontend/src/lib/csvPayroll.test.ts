import { describe, expect, it } from "vitest";

import { parsePayrollCsv, SAMPLE_BATCH_CSV } from "./csvPayroll";

describe("parsePayrollCsv", () => {
  it("parses the sample 3-person payroll CSV cleanly with zero errors", () => {
    const rows = parsePayrollCsv(SAMPLE_BATCH_CSV);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => !r.error)).toBe(true);
    expect(rows[0]?.amountLovelace).toBe(3_200_000_000n);
    expect(rows[0]?.cancellable).toBe(true);
    expect(rows[2]?.cliffDays).toBe(15);
    expect(rows[2]?.cancellable).toBe(false);
  });

  it("flags invalid address, insufficient ADA, and cliff > duration", () => {
    const bad = [
      "label,beneficiary_address,amount_ada,duration_days,cliff_days,cancellable",
      "Bad Addr,not_an_address,100,30,0,true",
      "Too Small,addr_test1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq,1,30,0,true",
      "Bad Cliff,addr_test1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq,100,10,20,true",
    ].join("\n");
    const rows = parsePayrollCsv(bad);
    expect(rows).toHaveLength(3);
    expect(rows[0]?.error).toMatch(/Bech32/);
    expect(rows[1]?.error).toMatch(/at least 2 ADA/);
    expect(rows[2]?.error).toMatch(/Cliff/);
  });
});
