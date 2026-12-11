import { type ActiveStream, computeStreamSnapshot } from "./streams.js";

const MS_PER_SEC = 1_000n;
const MS_PER_DAY = 86_400_000n;
const DAYS_PER_MONTH = 30n;
const LOVELACE_PER_ADA = 1_000_000n;

export type BurnMetrics = {
  totalStreamCount: number;
  activeStreamCount: number;
  totalLockedLovelace: bigint;
  totalClaimableLovelace: bigint;
  totalUnvestedLovelace: bigint;
  burnRatePerSecondLovelace: bigint;
  burnRatePerDayLovelace: bigint;
  monthlyRunRateLovelace: bigint;
};

export type RunwayPoint = {
  dayOffset: number;
  dateIso: string;
  projectedTreasuryLovelace: bigint;
  cumulativeOutflowLovelace: bigint;
  activeStreamCount: number;
};

export type RunwayForecast = {
  points: RunwayPoint[];
  runwayDays: number | null;
};

export function formatLovelaceAsAda(lovelace: bigint): string {
  const neg = lovelace < 0n ? "-" : "";
  const abs = lovelace < 0n ? -lovelace : lovelace;
  const whole = abs / LOVELACE_PER_ADA;
  const frac = (abs % LOVELACE_PER_ADA).toString().padStart(6, "0");
  return `${neg}${whole}.${frac}`;
}

export function computeBurnMetrics(
  streams: ActiveStream[],
  nowMs: number,
): BurnMetrics {
  let activeStreamCount = 0;
  let totalLockedLovelace = 0n;
  let totalClaimableLovelace = 0n;
  let totalUnvestedLovelace = 0n;
  let burnRatePerSecondLovelace = 0n;
  let burnRatePerDayLovelace = 0n;

  for (const s of streams) {
    const snap = computeStreamSnapshot(s.datum, s.utxo.output.amount, nowMs);
    totalLockedLovelace += snap.currentLovelace;
    totalClaimableLovelace += snap.claimableLovelace;
    totalUnvestedLovelace += snap.unvestedLovelace;

    if (nowMs < s.datum.endTime) {
      activeStreamCount += 1;
      const durationMs = BigInt(Math.max(1, s.datum.endTime - s.datum.startTime));
      if (nowMs >= s.datum.startTime) {
        burnRatePerSecondLovelace += (snap.totalLovelace * MS_PER_SEC) / durationMs;
        burnRatePerDayLovelace += (snap.totalLovelace * MS_PER_DAY) / durationMs;
      }
    }
  }

  return {
    totalStreamCount: streams.length,
    activeStreamCount,
    totalLockedLovelace,
    totalClaimableLovelace,
    totalUnvestedLovelace,
    burnRatePerSecondLovelace,
    burnRatePerDayLovelace,
    monthlyRunRateLovelace: burnRatePerDayLovelace * DAYS_PER_MONTH,
  };
}

/**
 * Projects remaining corporate treasury runway assuming active payroll burn rate
 * continues across recurring payroll cycles over `horizonDays`.
 */
export function computeRunwayForecast(
  treasuryBalanceLovelace: bigint,
  streams: ActiveStream[],
  nowMs: number,
  horizonDays = 90,
): RunwayForecast {
  const metrics = computeBurnMetrics(streams, nowMs);
  const dailyBurn = metrics.burnRatePerDayLovelace;

  const points: RunwayPoint[] = [];
  let runwayDays: number | null = null;

  if (dailyBurn > 0n) {
    runwayDays = Number(treasuryBalanceLovelace / dailyBurn);
  }

  for (let dayOffset = 0; dayOffset <= horizonDays; dayOffset++) {
    const dayMs = nowMs + dayOffset * Number(MS_PER_DAY);
    const activeAtDay = streams.filter((s) => dayMs < s.datum.endTime).length;
    const cumulativeOutflowLovelace = dailyBurn * BigInt(dayOffset);
    const projectedTreasuryLovelace =
      treasuryBalanceLovelace > cumulativeOutflowLovelace
        ? treasuryBalanceLovelace - cumulativeOutflowLovelace
        : 0n;

    points.push({
      dayOffset,
      dateIso: new Date(dayMs).toISOString().slice(0, 10),
      projectedTreasuryLovelace,
      cumulativeOutflowLovelace,
      activeStreamCount: activeAtDay,
    });
  }

  return { points, runwayDays };
}

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function generateAccountingCsv(
  streams: ActiveStream[],
  nowMs: number,
): string {
  const header = [
    "stream_id",
    "employer",
    "beneficiary",
    "cancellable",
    "start_iso",
    "cliff_iso",
    "end_iso",
    "total_ada",
    "vested_ada",
    "claimed_ada",
    "claimable_ada",
    "unvested_ada",
    "status",
  ].join(",");

  const rows = streams.map((s) => {
    const snap = computeStreamSnapshot(s.datum, s.utxo.output.amount, nowMs);
    const status = snap.isComplete
      ? "COMPLETE"
      : snap.isBeforeCliff
        ? "PRE_CLIFF"
        : "STREAMING";
    const cells = [
      s.datum.streamId,
      `${s.datum.employer.kind}:${s.datum.employer.hash}`,
      `${s.datum.beneficiary.kind}:${s.datum.beneficiary.hash}`,
      String(s.datum.cancellable),
      new Date(s.datum.startTime).toISOString(),
      new Date(s.datum.cliffTime).toISOString(),
      new Date(s.datum.endTime).toISOString(),
      formatLovelaceAsAda(snap.totalLovelace),
      formatLovelaceAsAda(snap.vestedLovelace),
      formatLovelaceAsAda(snap.withdrawnLovelace),
      formatLovelaceAsAda(snap.claimableLovelace),
      formatLovelaceAsAda(snap.unvestedLovelace),
      status,
    ];
    return cells.map(csvCell).join(",");
  });

  return [header, ...rows].join("\n");
}
