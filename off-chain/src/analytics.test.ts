import type { UTxO } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import {
  computeBurnMetrics,
  computeRunwayForecast,
  formatLovelaceAsAda,
  generateAccountingCsv,
} from "./analytics.js";
import type { ActiveStream } from "./streams.js";

const DAY_MS = 86_400_000;
const BASE_NOW = 1_700_000_000_000;

function makeActiveStream(
  id: string,
  totalAda: number,
  startOffsetDays: number,
  endOffsetDays: number,
  currentAda: number,
  cliffOffsetDays = startOffsetDays,
): ActiveStream {
  const startTime = BASE_NOW + startOffsetDays * DAY_MS;
  const cliffTime = BASE_NOW + cliffOffsetDays * DAY_MS;
  const endTime = BASE_NOW + endOffsetDays * DAY_MS;
  const totalLovelace = BigInt(totalAda) * 1_000_000n;
  const currentLovelace = BigInt(currentAda) * 1_000_000n;

  const utxo: UTxO = {
    input: { txHash: id.padEnd(64, "0"), outputIndex: 0 },
    output: {
      address: "addr_test1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
      amount: [{ unit: "lovelace", quantity: currentLovelace.toString() }],
    },
  };

  return {
    utxo,
    datum: {
      streamId: id.padEnd(64, "a"),
      employer: { kind: "key", hash: "aa".repeat(28) },
      beneficiary: { kind: "key", hash: "bb".repeat(28) },
      vesting: [{ policyId: "", assetName: "", total: totalLovelace }],
      startTime,
      cliffTime,
      endTime,
      recoveryTime: endTime + DAY_MS,
      cancellable: true,
    },
  };
}

describe("CardanoStream analytics engine", () => {
  it("computes burn rate and runway depletion day accurately", () => {
    // 300 ADA over 30 days = 10 ADA/day; 600 ADA over 30 days = 20 ADA/day -> 30 ADA/day total
    const s1 = makeActiveStream("1", 300, -10, 20, 200);
    const s2 = makeActiveStream("2", 600, -5, 25, 500);

    const metrics = computeBurnMetrics([s1, s2], BASE_NOW);
    expect(metrics.activeStreamCount).toBe(2);
    expect(metrics.totalLockedLovelace).toBe(700_000_000n);
    expect(metrics.burnRatePerDayLovelace).toBe(30_000_000n);
    expect(metrics.monthlyRunRateLovelace).toBe(900_000_000n);

    // 450 ADA treasury at 30 ADA/day = 15 days runway
    const forecast = computeRunwayForecast(450_000_000n, [s1, s2], BASE_NOW, 30);
    expect(forecast.runwayDays).toBe(15);
    expect(forecast.points).toHaveLength(31);
    expect(forecast.points[15]?.projectedTreasuryLovelace).toBe(0n);
    expect(forecast.points[10]?.projectedTreasuryLovelace).toBe(150_000_000n);
    expect(forecast.points[22]?.activeStreamCount).toBe(1);
  });

  it("handles zero active streams with infinite (null) runway", () => {
    const forecast = computeRunwayForecast(1_000_000_000n, [], BASE_NOW, 10);
    expect(forecast.runwayDays).toBeNull();
    expect(forecast.points[10]?.projectedTreasuryLovelace).toBe(1_000_000_000n);
  });

  it("formats ADA and exports RFC-4180 accounting CSV", () => {
    expect(formatLovelaceAsAda(1_500_000n)).toBe("1.500000");
    const s1 = makeActiveStream("1", 300, -10, 20, 200);
    const csv = generateAccountingCsv([s1], BASE_NOW);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("stream_id,employer,beneficiary");
    expect(lines[1]).toContain("300.000000");
    expect(lines[1]).toContain("STREAMING");
  });
});
