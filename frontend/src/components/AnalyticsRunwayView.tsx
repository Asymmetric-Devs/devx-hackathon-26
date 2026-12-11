import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import {
  computeBurnMetrics,
  computeRunwayForecast,
  computeStreamSnapshot,
  formatLovelaceAsAda,
  generateAccountingCsv,
} from "devx-hackathon-26-off-chain";

import { useI18n } from "../i18n";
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
  const { t, locale } = useI18n();
  const [horizonDays, setHorizonDays] = useState<30 | 60 | 90>(90);
  const nowMs = useMemo(() => Date.now(), [streams, horizonDays]);
  const numLocale = locale === "es" ? "es-AR" : "en-US";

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
          <h1 className="font-display text-[22px] font-bold tracking-[-0.025em] text-[var(--ink-primary)]">
            {t.analytics.title}
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)]">
            {t.analytics.sub}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-4 py-2 font-mono-tabular text-[11.5px] font-semibold text-[var(--bg-surface)] uppercase transition-colors hover:border-[var(--accent-chrono)] hover:bg-[var(--accent-chrono)] hover:text-white"
        >
          <Download className="h-3.5 w-3.5" />
          {t.analytics.exportCsv}
        </button>
      </div>

      {/* 4 KPI Ledger Strip */}
      <section className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] border border-[var(--ink-primary)] bg-[var(--bg-surface)] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4.5">
          <div className="font-mono-tabular text-[11px] font-medium tracking-[0.04em] text-[var(--ink-muted)] uppercase">
            {t.analytics.kpiRunRate}
          </div>
          <div className="font-mono-tabular mt-1.5 text-[24px] font-semibold text-[var(--ink-primary)]">
            {Number(
              formatLovelaceAsAda(metrics.monthlyRunRateLovelace),
            ).toLocaleString(numLocale, { maximumFractionDigits: 0 })}{" "}
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">
              ADA
            </span>
          </div>
          <div className="mt-0.5 text-[11.5px] text-[var(--ink-secondary)]">
            {t.analytics.kpiAcross} {metrics.activeStreamCount}{" "}
            {t.analytics.kpiVaultsSuffix}
          </div>
        </div>

        <div className="p-4.5">
          <div className="font-mono-tabular text-[11px] font-medium tracking-[0.04em] text-[var(--ink-muted)] uppercase">
            {t.analytics.kpiDailyBurn}
          </div>
          <div className="font-mono-tabular mt-1.5 text-[24px] font-semibold text-[var(--ink-primary)]">
            {Number(
              formatLovelaceAsAda(metrics.burnRatePerDayLovelace),
            ).toLocaleString(numLocale, { maximumFractionDigits: 1 })}{" "}
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">
              {t.common.perDay}
            </span>
          </div>
          <div className="font-mono-tabular mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
            {formatLovelaceAsAda(metrics.burnRatePerSecondLovelace)}{" "}
            {t.common.perSec}
          </div>
        </div>

        <div className="p-4.5">
          <div className="font-mono-tabular text-[11px] font-medium tracking-[0.04em] text-[var(--ink-muted)] uppercase">
            {t.analytics.kpiRunway}
          </div>
          <div
            className={`font-mono-tabular mt-1.5 text-[24px] font-semibold ${
              forecast.runwayDays !== null && forecast.runwayDays < 45
                ? "text-[var(--accent-crimson)]"
                : "text-[var(--accent-emerald)]"
            }`}
          >
            {forecast.runwayDays === null
              ? t.analytics.kpiNoBurn
              : `${forecast.runwayDays} ${t.analytics.kpiDays}`}
          </div>
          <div className="mt-0.5 text-[11.5px] text-[var(--ink-secondary)]">
            {t.analytics.kpiTreasuryPrefix}{" "}
            {Number(
              formatLovelaceAsAda(treasury.lovelaceBalance),
            ).toLocaleString(numLocale, { maximumFractionDigits: 0 })}{" "}
            ADA
          </div>
        </div>

        <div className="p-4.5">
          <div className="font-mono-tabular text-[11px] font-medium tracking-[0.04em] text-[var(--ink-muted)] uppercase">
            {t.analytics.kpiLocked}
          </div>
          <div className="font-mono-tabular mt-1.5 text-[24px] font-semibold text-[var(--ink-primary)]">
            {Number(
              formatLovelaceAsAda(metrics.totalLockedLovelace),
            ).toLocaleString(numLocale, { maximumFractionDigits: 0 })}{" "}
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">
              ADA
            </span>
          </div>
          <div className="mt-0.5 text-[11.5px] text-[var(--ink-secondary)]">
            {t.analytics.kpiUnvestedPrefix}{" "}
            {Number(
              formatLovelaceAsAda(metrics.totalUnvestedLovelace),
            ).toLocaleString(numLocale, { maximumFractionDigits: 0 })}{" "}
            ADA
          </div>
        </div>
      </section>

      {/* Interactive Treasury Runway Forecast */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[16px] font-bold text-[var(--ink-primary)]">
              {t.analytics.chartTitle}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-4 text-[12px] text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-4 bg-[var(--ink-primary)]" />
                {t.analytics.legendTreasury}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 border-t-2 border-dashed border-[var(--accent-chrono)]" />
                {t.analytics.legendBurn}
              </span>
            </div>
          </div>

          <div className="inline-flex border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono-tabular text-[11px]">
            {([30, 60, 90] as const).map((days, idx) => (
              <button
                key={days}
                type="button"
                onClick={() => setHorizonDays(days)}
                className={`px-3 py-1.5 font-semibold transition-colors ${
                  idx > 0 ? "border-l border-[var(--border-hairline)]" : ""
                } ${
                  horizonDays === days
                    ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {`${days}d`}
              </button>
            ))}
          </div>
        </div>

        <RunwayChart
          points={forecast.points}
          runwayDays={forecast.runwayDays}
        />
      </section>

      {/* Department & Stream Cost Ledger */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="border-b border-[var(--border-hairline)] px-5 py-3.5">
          <h2 className="font-display text-[15.5px] font-bold text-[var(--ink-primary)]">
            {t.analytics.ledgerTitle}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-mono-tabular text-[11px] text-[var(--ink-secondary)] uppercase">
                <th className="px-5 py-2.5 font-semibold">
                  {t.analytics.colStream}
                </th>
                <th className="px-4 py-2.5 font-semibold">
                  {t.analytics.colCostCenter}
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  {t.analytics.colDailyRate}
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  {t.analytics.colTotalBudget}
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  {t.analytics.colVestedPct}
                </th>
                <th className="px-5 py-2.5 text-right font-semibold">
                  {t.analytics.colStatus}
                </th>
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
                  <tr
                    key={s.datum.streamId}
                    className="hover:bg-[var(--bg-canvas)]/60"
                  >
                    <td className="font-display px-5 py-3 font-bold text-[var(--ink-primary)]">
                      {s.label}
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-secondary)]">
                      {s.department}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-[var(--ink-primary)]">
                      {dailyAda.toFixed(1)} {t.common.perDay}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-[var(--ink-secondary)]">
                      {Number(
                        formatLovelaceAsAda(snap.totalLovelace),
                      ).toLocaleString(numLocale, {
                        maximumFractionDigits: 0,
                      })}{" "}
                      ADA
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-[var(--ink-secondary)]">
                      {snap.progressPct.toFixed(1)}%
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span
                        className={`px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold uppercase ${
                          snap.isComplete
                            ? "bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald)]"
                            : snap.isBeforeCliff
                              ? "bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]"
                              : "bg-[var(--accent-chrono-bg)] text-[var(--accent-chrono)]"
                        }`}
                      >
                        {snap.isComplete
                          ? t.analytics.statusCompleted
                          : snap.isBeforeCliff
                            ? t.analytics.statusPreCliff
                            : t.analytics.statusStreaming}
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
