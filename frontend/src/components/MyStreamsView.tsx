import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
} from "lucide-react";
import {
  computeStreamSnapshot,
  formatLovelaceAsAda,
} from "devx-hackathon-26-off-chain";

import { useI18n } from "../i18n";
import { formatShortHash } from "../lib/cardano";
import type { AppMode, LabeledStream, ReceiptRecord } from "../types";
import {
  LiveAggregateClaimable,
  LiveStreamCounter,
} from "./LiveAdaCounter";

type MyStreamsViewProps = {
  mode: AppMode;
  connectedKeyHash: string | null;
  streams: LabeledStream[];
  receipts: ReceiptRecord[];
  protocolPaused: boolean;
  onClaimStream: (stream: LabeledStream) => Promise<void>;
  busyStreamId: string | null;
};

type StatusFilter = "all" | "streaming" | "cliff" | "complete";

function MiniSweepDial() {
  const [angle, setAngle] = useState<number>(() => ((Date.now() % 60_000) / 60_000) * 360);

  useEffect(() => {
    const id = window.setInterval(() => {
      setAngle(((Date.now() % 60_000) / 60_000) * 360);
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  return (
    <svg
      viewBox="0 0 64 64"
      className="h-14 w-14 shrink-0 select-none"
      aria-hidden="true"
    >
      <circle
        cx="32"
        cy="32"
        r="29"
        fill="var(--bg-surface)"
        stroke="var(--ink-primary)"
        strokeWidth="1.5"
      />
      {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
        <line
          key={deg}
          x1="32"
          y1="6"
          x2="32"
          y2={deg % 90 === 0 ? "12" : "9.5"}
          stroke="var(--ink-primary)"
          strokeWidth={deg % 90 === 0 ? "1.8" : "1"}
          transform={`rotate(${deg} 32 32)`}
        />
      ))}
      <g transform={`rotate(${angle} 32 32)`}>
        <line
          x1="32"
          y1="38"
          x2="32"
          y2="13"
          stroke="var(--accent-chrono)"
          strokeWidth="1.6"
        />
        <circle cx="32" cy="14" r="2.6" fill="var(--accent-chrono)" />
      </g>
      <circle cx="32" cy="32" r="2.2" fill="var(--ink-primary)" />
    </svg>
  );
}

export function MyStreamsView({
  mode,
  connectedKeyHash,
  streams,
  receipts,
  protocolPaused,
  onClaimStream,
  busyStreamId,
}: MyStreamsViewProps) {
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const nowSnapshot = useMemo(() => Date.now(), [streams]);
  const numLocale = locale === "es" ? "es-AR" : "en-US";

  const inflowPerSec = useMemo(() => {
    let total = 0n;
    for (const s of streams) {
      const snap = computeStreamSnapshot(
        s.datum,
        s.utxo.output.amount,
        nowSnapshot,
      );
      if (!snap.isComplete && nowSnapshot >= s.datum.startTime) {
        total += snap.ratePerSecondLovelace;
      }
    }
    return total;
  }, [streams, nowSnapshot]);

  const filteredStreams = useMemo(() => {
    return streams.filter((s) => {
      const snap = computeStreamSnapshot(
        s.datum,
        s.utxo.output.amount,
        nowSnapshot,
      );
      if (filter === "streaming") return !snap.isBeforeCliff && !snap.isComplete;
      if (filter === "cliff") return snap.isBeforeCliff;
      if (filter === "complete") return snap.isComplete;
      return true;
    });
  }, [streams, filter, nowSnapshot]);

  return (
    <div className="space-y-6">
      {/* Exposed Swiss Chronograph Hero Instrument */}
      <section className="border border-[var(--ink-primary)] bg-[var(--bg-surface)]">
        <div className="flex flex-col justify-between gap-5 p-6 md:flex-row md:items-center">
          <div className="flex items-start gap-4 sm:items-center">
            <MiniSweepDial />
            <div>
              <div className="spec-label">{t.streams.heroKicker}</div>
              <div className="mt-1 text-[13px] text-[var(--ink-secondary)]">
                {t.streams.availableLabel}
              </div>
              <div className="mt-1 text-[32px] leading-none font-semibold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[42px]">
                <LiveAggregateClaimable streams={streams} />
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 md:items-end">
            {protocolPaused ? (
              <div className="inline-flex items-center gap-1.5 border border-[var(--accent-chrono-border)] bg-[var(--accent-chrono-bg)] px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--accent-chrono)]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                {t.streams.pausedNotice}
              </div>
            ) : (
              <div className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                {t.streams.permissionlessNotice}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-2.5 font-mono-tabular text-[12px] text-[var(--ink-secondary)]">
          <span>
            {t.streams.inflowLabel}{" "}
            <strong className="font-semibold text-[var(--accent-chrono)]">
              +{formatLovelaceAsAda(inflowPerSec)} {t.common.perSec}
            </strong>
          </span>
          <span>
            {t.streams.activeVaultsLabel}{" "}
            <strong className="font-semibold text-[var(--ink-primary)]">
              {streams.length}
            </strong>
          </span>
        </div>
      </section>

      {/* Incoming Streams Ledger */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h1 className="font-display text-[19px] font-bold tracking-[-0.025em] text-[var(--ink-primary)]">
              {t.streams.ledgerTitle}
            </h1>
            <p className="text-[12.5px] text-[var(--ink-muted)]">
              {t.streams.ledgerSub}
            </p>
          </div>

          <div className="inline-flex border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono-tabular text-[11px]">
            {(
              [
                ["all", t.streams.filterAll],
                ["streaming", t.streams.filterStreaming],
                ["cliff", t.streams.filterCliff],
                ["complete", t.streams.filterComplete],
              ] as const
            ).map(([key, label], idx) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 font-semibold uppercase transition-colors ${
                  idx > 0 ? "border-l border-[var(--border-hairline)]" : ""
                } ${
                  filter === key
                    ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredStreams.length === 0 ? (
          <div className="p-10 text-center text-[13.5px] text-[var(--ink-muted)]">
            {t.streams.emptyFilter}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {filteredStreams.map((stream) => {
              const snap = computeStreamSnapshot(
                stream.datum,
                stream.utxo.output.amount,
                nowSnapshot,
              );
              const duration = Math.max(
                1,
                stream.datum.endTime - stream.datum.startTime,
              );
              const cliffPct = Math.min(
                100,
                Math.max(
                  0,
                  ((stream.datum.cliffTime - stream.datum.startTime) /
                    duration) *
                    100,
                ),
              );
              const isBeneficiary =
                mode === "sandbox" ||
                (connectedKeyHash !== null &&
                  connectedKeyHash === stream.datum.beneficiary.hash.toLowerCase());
              const canClaim =
                !snap.isBeforeCliff && snap.currentLovelace > 0n && isBeneficiary;
              const isBusy = busyStreamId === stream.datum.streamId;

              return (
                <div
                  key={stream.datum.streamId}
                  className="grid grid-cols-1 gap-4 px-5 py-4 transition-colors hover:bg-[var(--bg-canvas)]/70 lg:grid-cols-12 lg:items-center"
                >
                  <div className="lg:col-span-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-[15px] font-bold text-[var(--ink-primary)]">
                        {stream.label}
                      </span>
                      {!stream.datum.cancellable ? (
                        <span
                          className="inline-flex items-center gap-1 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[var(--ink-secondary)] uppercase"
                          title={t.streams.irrevocableTitle}
                        >
                          <Lock className="h-3 w-3" />
                          {t.streams.irrevocable}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-[var(--ink-muted)]">
                      <span>{stream.employerDisplay}</span>
                      <span className="font-mono-tabular">
                        ID {formatShortHash(stream.datum.streamId, 8, 4)}
                      </span>
                    </div>
                  </div>

                  {/* Calibrated Vesting Ruler */}
                  <div className="lg:col-span-3">
                    <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                      <span className="font-medium text-[var(--ink-secondary)]">
                        {snap.isBeforeCliff ? (
                          <span className="inline-flex items-center gap-1 text-[var(--accent-amber)]">
                            <Clock className="h-3 w-3" />
                            {t.streams.cliffUnlocks}{" "}
                            {new Date(stream.datum.cliffTime).toLocaleDateString(
                              numLocale,
                            )}
                          </span>
                        ) : snap.isComplete ? (
                          <span className="inline-flex items-center gap-1 text-[var(--accent-emerald)]">
                            <CheckCircle2 className="h-3 w-3" />
                            {t.streams.fullyVested}
                          </span>
                        ) : (
                          <span>
                            {snap.progressPct.toFixed(1)}
                            {t.streams.vestedSuffix}
                          </span>
                        )}
                      </span>
                      <span className="font-mono-tabular text-[var(--ink-muted)]">
                        {Number(
                          formatLovelaceAsAda(snap.totalLovelace),
                        ).toLocaleString(numLocale, {
                          maximumFractionDigits: 0,
                        })}{" "}
                        ADA
                      </span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden bg-[var(--bg-subtle)]">
                      <div
                        className={`h-full ${
                          snap.isBeforeCliff
                            ? "bg-[var(--accent-amber)]"
                            : snap.isComplete
                              ? "bg-[var(--accent-emerald)]"
                              : "bg-[var(--ink-primary)]"
                        }`}
                        style={{ width: `${Math.min(100, snap.progressPct)}%` }}
                      />
                      {cliffPct > 0 && cliffPct < 100 ? (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-[var(--accent-chrono)]"
                          style={{ left: `${cliffPct}%` }}
                        />
                      ) : null}
                    </div>
                    <div className="mt-1 flex justify-between font-mono-tabular text-[10.5px] text-[var(--ink-muted)]">
                      <span>
                        {t.streams.withdrawn}{" "}
                        {Number(
                          formatLovelaceAsAda(snap.withdrawnLovelace),
                        ).toLocaleString(numLocale, {
                          maximumFractionDigits: 1,
                        })}
                      </span>
                      <span>
                        {t.streams.ends}{" "}
                        {new Date(stream.datum.endTime).toLocaleDateString(
                          numLocale,
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Live Claimable Column */}
                  <div className="lg:col-span-3 lg:text-right">
                    <div className="font-mono-tabular text-[10px] tracking-[0.08em] text-[var(--ink-muted)] uppercase">
                      {t.streams.claimableNow}
                    </div>
                    <div className="mt-0.5 text-[16.5px] font-semibold text-[var(--accent-chrono)]">
                      <LiveStreamCounter stream={stream} field="claimable" />
                    </div>
                  </div>

                  {/* Action Pusher */}
                  <div className="lg:col-span-2 lg:text-right">
                    <button
                      type="button"
                      disabled={!canClaim || isBusy}
                      onClick={() => onClaimStream(stream)}
                      title={
                        !isBeneficiary && mode === "live"
                          ? locale === "es"
                            ? "Conecta la billetera beneficiaria en Lace para retirar"
                            : "Switch to the beneficiary wallet in Lace to withdraw"
                          : undefined
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-3.5 py-2 font-mono-tabular text-[11px] font-semibold tracking-[0.05em] text-[var(--bg-surface)] uppercase transition-colors hover:border-[var(--accent-chrono)] hover:bg-[var(--accent-chrono)] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 lg:w-auto"
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      {isBusy
                        ? t.streams.signing
                        : !isBeneficiary && mode === "live"
                          ? locale === "es"
                            ? "Solo beneficiario"
                            : "Beneficiary only"
                          : snap.isComplete
                            ? t.streams.finalClaim
                            : t.streams.withdraw}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Settlement Receipts */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="border-b border-[var(--border-hairline)] px-5 py-3.5">
          <h2 className="font-display text-[15.5px] font-bold text-[var(--ink-primary)]">
            {t.streams.receiptsTitle}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono-tabular text-[10.5px] text-[var(--ink-secondary)] uppercase">
                <th className="px-5 py-2.5 font-semibold">
                  {t.streams.colEvent}
                </th>
                <th className="px-4 py-2.5 font-semibold">
                  {t.streams.colCounterparty}
                </th>
                <th className="px-4 py-2.5 font-semibold">
                  {t.streams.colAmount}
                </th>
                <th className="px-4 py-2.5 font-semibold">{t.streams.colTx}</th>
                <th className="px-5 py-2.5 text-right font-semibold">
                  {t.streams.colTime}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {receipts.slice(0, 6).map((r) => (
                <tr key={r.id} className="hover:bg-[var(--bg-canvas)]/70">
                  <td className="px-5 py-3">
                    <div className="font-semibold text-[var(--ink-primary)]">
                      {r.kind === "claim"
                        ? t.streams.eventClaim
                        : r.kind === "open_fee"
                          ? t.streams.eventOpenFee
                          : r.kind === "cancel_payout"
                            ? t.streams.eventCancelPayout
                            : r.kind === "guard_blocked"
                              ? t.streams.eventGuardBlocked
                              : t.streams.eventTreasuryDeposit}
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-muted)]">
                      {locale === "es" && r.noteEs ? r.noteEs : r.note}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[var(--ink-secondary)]">
                    {r.counterparty}
                  </td>
                  <td className="font-mono-tabular px-4 py-3 font-semibold text-[var(--ink-primary)]">
                    {r.amountAda} ADA
                  </td>
                  <td className="font-mono-tabular px-4 py-3 text-[var(--ink-muted)]">
                    {mode === "live" && /^[0-9a-f]{64}$/i.test(r.txHash) ? (
                      <a
                        href={`https://preprod.cardanoscan.io/transaction/${r.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--accent-chrono)] underline-offset-2 hover:underline"
                      >
                        {formatShortHash(r.txHash, 10, 6)} ↗
                      </a>
                    ) : (
                      formatShortHash(r.txHash, 10, 6)
                    )}
                  </td>
                  <td className="font-mono-tabular px-5 py-3 text-right text-[var(--ink-muted)]">
                    {new Date(r.timestampMs).toLocaleTimeString(numLocale, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
