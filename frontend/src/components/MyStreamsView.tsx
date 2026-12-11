import { useMemo, useState } from "react";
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

import { formatShortHash } from "../lib/cardano";
import type { LabeledStream, ReceiptRecord } from "../types";
import {
  LiveAggregateClaimable,
  LiveStreamCounter,
} from "./LiveAdaCounter";

type MyStreamsViewProps = {
  streams: LabeledStream[];
  receipts: ReceiptRecord[];
  protocolPaused: boolean;
  onClaimStream: (stream: LabeledStream) => Promise<void>;
  busyStreamId: string | null;
};

type StatusFilter = "all" | "streaming" | "cliff" | "complete";

export function MyStreamsView({
  streams,
  receipts,
  protocolPaused,
  onClaimStream,
  busyStreamId,
}: MyStreamsViewProps) {
  const [filter, setFilter] = useState<StatusFilter>("all");
  const nowSnapshot = useMemo(() => Date.now(), [streams]);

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
      {/* Focal Hero: Live Accrued Balance */}
      <section className="rounded-lg border border-[var(--border-hairline)] border-l-4 border-l-[var(--accent-emerald)] bg-[var(--bg-surface)] p-6">
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink-secondary)]">
              <span className="live-dot h-2 w-2 rounded-full bg-[var(--accent-emerald)]" />
              <span>Available to withdraw across active streams</span>
            </div>
            <div className="mt-2 text-[34px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[42px]">
              <LiveAggregateClaimable streams={streams} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--ink-secondary)]">
              <span>
                Streaming inflow:{" "}
                <strong className="font-mono-tabular font-semibold text-[var(--accent-emerald)]">
                  +{formatLovelaceAsAda(inflowPerSec)} ADA/s
                </strong>
              </span>
              <span>
                Active vaults:{" "}
                <strong className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                  {streams.length}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 md:items-end">
            {protocolPaused ? (
              <div className="inline-flex items-center gap-1.5 rounded border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-3 py-1.5 text-[12px] font-medium text-[var(--accent-emerald)]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Non-custodial: withdrawals stay open while protocol is paused
              </div>
            ) : (
              <div className="text-[12px] text-[var(--ink-muted)]">
                Permissionless Plutus V3 claim — no employer signature required
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Incoming Streams Ledger */}
      <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5">
          <div>
            <h1 className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
              Incoming salary & grant streams
            </h1>
            <p className="text-[12.5px] text-[var(--ink-muted)]">
              Balances unlock every second on-chain between start time and end time.
            </p>
          </div>

          <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-[12px]">
            {(
              [
                ["all", "All"],
                ["streaming", "Streaming"],
                ["cliff", "Pre-cliff"],
                ["complete", "Completed"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded px-2.5 py-1 font-medium transition-colors ${
                  filter === key
                    ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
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
            No streams match this filter right now.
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
                  ((stream.datum.cliffTime - stream.datum.startTime) / duration) *
                    100,
                ),
              );
              const canClaim = !snap.isBeforeCliff && snap.currentLovelace > 0n;
              const isBusy = busyStreamId === stream.datum.streamId;

              return (
                <div
                  key={stream.datum.streamId}
                  className="grid grid-cols-1 gap-4 px-5 py-4 lg:grid-cols-12 lg:items-center"
                >
                  <div className="lg:col-span-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                        {stream.label}
                      </span>
                      {!stream.datum.cancellable ? (
                        <span
                          className="inline-flex items-center gap-1 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                          title="Irrevocable grant: employer cannot cancel early"
                        >
                          <Lock className="h-3 w-3" />
                          Irrevocable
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

                  {/* Vesting Progress Ruler */}
                  <div className="lg:col-span-3">
                    <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                      <span className="font-medium text-[var(--ink-secondary)]">
                        {snap.isBeforeCliff ? (
                          <span className="inline-flex items-center gap-1 text-[var(--accent-amber)]">
                            <Clock className="h-3 w-3" />
                            Cliff unlocks{" "}
                            {new Date(stream.datum.cliffTime).toLocaleDateString()}
                          </span>
                        ) : snap.isComplete ? (
                          <span className="inline-flex items-center gap-1 text-[var(--accent-emerald)]">
                            <CheckCircle2 className="h-3 w-3" />
                            Fully vested (closes NFT)
                          </span>
                        ) : (
                          <span>
                            {snap.progressPct.toFixed(1)}% vested
                          </span>
                        )}
                      </span>
                      <span className="font-mono-tabular text-[var(--ink-muted)]">
                        {Number(
                          formatLovelaceAsAda(snap.totalLovelace),
                        ).toLocaleString("en-US", {
                          maximumFractionDigits: 0,
                        })}{" "}
                        ADA
                      </span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className={`h-full rounded-full ${
                          snap.isBeforeCliff
                            ? "bg-amber-400"
                            : snap.isComplete
                              ? "bg-[var(--accent-emerald)]"
                              : "bg-[var(--accent-cobalt)]"
                        }`}
                        style={{ width: `${Math.min(100, snap.progressPct)}%` }}
                      />
                      {cliffPct > 0 && cliffPct < 100 ? (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-900/60"
                          style={{ left: `${cliffPct}%` }}
                          title="Cliff unlock threshold"
                        />
                      ) : null}
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-[var(--ink-muted)]">
                      <span>
                        Withdrawn{" "}
                        <span className="font-mono-tabular">
                          {Number(
                            formatLovelaceAsAda(snap.withdrawnLovelace),
                          ).toLocaleString("en-US", {
                            maximumFractionDigits: 1,
                          })}
                        </span>
                      </span>
                      <span>
                        Ends {new Date(stream.datum.endTime).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {/* Live Claimable Column */}
                  <div className="lg:col-span-3 lg:text-right">
                    <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                      Claimable now
                    </div>
                    <div className="mt-0.5 text-[16px] font-semibold text-[var(--accent-emerald)]">
                      <LiveStreamCounter stream={stream} field="claimable" />
                    </div>
                  </div>

                  {/* Action */}
                  <div className="lg:col-span-2 lg:text-right">
                    <button
                      type="button"
                      disabled={!canClaim || isBusy}
                      onClick={() => onClaimStream(stream)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[var(--accent-cobalt)] px-3.5 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-cobalt-hover)] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 lg:w-auto"
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      {isBusy
                        ? "Signing..."
                        : snap.isComplete
                          ? "Final claim"
                          : "Withdraw"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Settlement Receipts */}
      <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="border-b border-[var(--border-hairline)] px-5 py-3.5">
          <h2 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
            Recent on-chain settlement receipts
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                <th className="px-5 py-2.5 font-semibold">Event</th>
                <th className="px-4 py-2.5 font-semibold">Counterparty</th>
                <th className="px-4 py-2.5 font-semibold">Amount</th>
                <th className="px-4 py-2.5 font-semibold">Transaction</th>
                <th className="px-5 py-2.5 text-right font-semibold">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {receipts.slice(0, 6).map((r) => (
                <tr key={r.id} className="hover:bg-[var(--bg-canvas)]">
                  <td className="px-5 py-3">
                    <div className="font-medium text-[var(--ink-primary)]">
                      {r.kind === "claim"
                        ? "Withdrawal"
                        : r.kind === "open_fee"
                          ? "Protocol fee"
                          : r.kind === "cancel_payout"
                            ? "Early cancel split"
                            : r.kind === "guard_blocked"
                              ? "payroll_guard rejected"
                              : "Treasury deposit"}
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-muted)]">
                      {r.note}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[var(--ink-secondary)]">
                    {r.counterparty}
                  </td>
                  <td className="font-mono-tabular px-4 py-3 font-medium text-[var(--ink-primary)]">
                    {r.amountAda} ADA
                  </td>
                  <td className="font-mono-tabular px-4 py-3 text-[var(--ink-muted)]">
                    {formatShortHash(r.txHash, 10, 6)}
                  </td>
                  <td className="px-5 py-3 text-right text-[var(--ink-muted)]">
                    {new Date(r.timestampMs).toLocaleTimeString([], {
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
