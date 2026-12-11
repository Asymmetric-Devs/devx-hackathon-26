import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import {
  computeBurnMetrics,
  computeRunwayForecast,
  computeStreamSnapshot,
  formatLovelaceAsAda,
  generateAccountingCsv,
} from "devx-hackathon-26-off-chain";

import type { LabeledStream, SandboxTreasurySnapshot } from "../types";
import { RunwayChart } from "./RunwayChart";

type AnalyticsRunwayViewProps = {
  streams: LabeledStream[];
  treasury: SandboxTreasurySnapshot;
};

export function AnalyticsRunwayView({
  streams,
  treasury,
}: AnalyticsRunwayViewProps) {
  const [horizonDays, setHorizonDays] = useState<30 | 60 | 90>(90);
  const nowMs = useMemo(() => Date.now(), [streams, horizonDays]);

  const metrics = useMemo(
    () => computeBurnMetrics(streams, nowMs),
    [streams, nowMs],
  );

  const forecast = useMemo(
    () =>
      computeRunwayForecast(
        treasury.lovelaceBalance,
        streams,
        nowMs,
        horizonDays,
      ),
    [treasury.lovelaceBalance, streams, nowMs, horizonDays],
  );

  const handleExportCsv = () => {
    const csv = generateAccountingCsv(streams, Date.now());
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cardanostream-payroll-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            Payroll analytics & treasury runway
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)]">
            Computed deterministically from on-chain StreamDatum UTxOs — zero centralized database.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--ink-primary)] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          Export accounting CSV
        </button>
      </div>

      {/* 4 KPI Ledger Strip */}
      <section className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4.5">
          <div className="text-[12px] font-medium text-[var(--ink-muted)]">
            Monthly payroll run-rate
          </div>
          <div className="font-mono-tabular mt-1.5 text-[22px] font-semibold text-[var(--ink-primary)]">
            {Number(
              formatLovelaceAsAda(metrics.monthlyRunRateLovelace),
            ).toLocaleString("en-US", { maximumFractionDigits: 0 })}{" "}
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">
              ADA
            </span>
          </div>
          <div className="mt-0.5 text-[11.5px] text-[var(--ink-secondary)]">
            Across {metrics.activeStreamCount} active streaming vaults
          </div>
        </div>

        <div className="p-4.5">
          <div className="text-[12px] font-medium text-[var(--ink-muted)]">
            Daily burn rate
          </div>
          <div className="font-mono-tabular mt-1.5 text-[22px] font-semibold text-[var(--ink-primary)]">
            {Number(
              formatLovelaceAsAda(metrics.burnRatePerDayLovelace),
            ).toLocaleString("en-US", { maximumFractionDigits: 1 })}{" "}
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">
              ADA/d
            </span>
          </div>
          <div className="font-mono-tabular mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
            {formatLovelaceAsAda(metrics.burnRatePerSecondLovelace)} ADA/sec
          </div>
        </div>

        <div className="p-4.5">
          <div className="text-[12px] font-medium text-[var(--ink-muted)]">
            Projected treasury runway
          </div>
          <div
            className={`font-mono-tabular mt-1.5 text-[22px] font-semibold ${
              forecast.runwayDays !== null && forecast.runwayDays < 45
                ? "text-[var(--accent-crimson)]"
                : "text-[var(--accent-emerald)]"
            }`}
          >
            {forecast.runwayDays === null
              ? "No burn"
              : `${forecast.runwayDays} days`}
          </div>
          <div className="mt-0.5 text-[11.5px] text-[var(--ink-secondary)]">
            Treasury:{" "}
            {Number(
              formatLovelaceAsAda(treasury.lovelaceBalance),
            ).toLocaleString("en-US", { maximumFractionDigits: 0 })}{" "}
            ADA
          </div>
        </div>

        <div className="p-4.5">
          <div className="text-[12px] font-medium text-[var(--ink-muted)]">
            Locked in stream vaults
          </div>
          <div className="font-mono-tabular mt-1.5 text-[22px] font-semibold text-[var(--ink-primary)]">
            {Number(
              formatLovelaceAsAda(metrics.totalLockedLovelace),
            ).toLocaleString("en-US", { maximumFractionDigits: 0 })}{" "}
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">
              ADA
            </span>
          </div>
          <div className="mt-0.5 text-[11.5px] text-[var(--ink-secondary)]">
            Unvested:{" "}
            {Number(
              formatLovelaceAsAda(metrics.totalUnvestedLovelace),
            ).toLocaleString("en-US", { maximumFractionDigits: 0 })}{" "}
            ADA
          </div>
        </div>
      </section>

      {/* Interactive Treasury Runway Forecast */}
      <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Treasury runway vs. cumulative payroll outflow
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-4 text-[12px] text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-4 rounded-xs bg-[var(--accent-cobalt)]" />
                Projected treasury balance (ADA)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 border-t-2 border-dashed border-[var(--accent-emerald)]" />
                Cumulative payroll burn (ADA)
              </span>
            </div>
          </div>

          <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-[12px]">
            {([30, 60, 90] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setHorizonDays(days)}
                className={`rounded px-2.5 py-1 font-semibold ${
                  horizonDays === days
                    ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                {`${days}d`}
              </button>
            ))}
          </div>
        </div>

        <RunwayChart points={forecast.points} runwayDays={forecast.runwayDays} />
      </section>

      {/* Department & Stream Cost Ledger */}
      <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="border-b border-[var(--border-hairline)] px-5 py-3.5">
          <h2 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
            Cost allocation ledger by stream
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                <th className="px-5 py-2.5 font-semibold">Stream</th>
                <th className="px-4 py-2.5 font-semibold">Cost center</th>
                <th className="px-4 py-2.5 text-right font-semibold">Daily rate</th>
                <th className="px-4 py-2.5 text-right font-semibold">Total budget</th>
                <th className="px-4 py-2.5 text-right font-semibold">Vested %</th>
                <th className="px-5 py-2.5 text-right font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {streams.map((s) => {
                const snap = computeStreamSnapshot(
                  s.datum,
                  s.utxo.output.amount,
                  nowMs,
                );
                const durationDays = Math.max(
                  1,
                  (s.datum.endTime - s.datum.startTime) / 86_400_000,
                );
                const dailyAda =
                  Number(snap.totalLovelace) / 1_000_000 / durationDays;
                return (
                  <tr key={s.datum.streamId}>
                    <td className="px-5 py-3 font-medium text-[var(--ink-primary)]">
                      {s.label}
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-secondary)]">
                      {s.department}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-[var(--ink-primary)]">
                      {dailyAda.toFixed(1)} ADA/d
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-[var(--ink-secondary)]">
                      {Number(
                        formatLovelaceAsAda(snap.totalLovelace),
                      ).toLocaleString("en-US", { maximumFractionDigits: 0 })}{" "}
                      ADA
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-[var(--ink-secondary)]">
                      {snap.progressPct.toFixed(1)}%
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          snap.isComplete
                            ? "bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald)]"
                            : snap.isBeforeCliff
                              ? "bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]"
                              : "bg-blue-50 text-[var(--accent-cobalt)]"
                        }`}
                      >
                        {snap.isComplete
                          ? "Completed"
                          : snap.isBeforeCliff
                            ? "Pre-cliff"
                            : "Streaming"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
