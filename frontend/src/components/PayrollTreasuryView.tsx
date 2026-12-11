import { useState } from "react";
import {
  FileSpreadsheet,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Slash,
  Vault,
} from "lucide-react";
import {
  formatLovelaceAsAda,
  type StreamProtocolParams,
} from "devx-hackathon-26-off-chain";

import { formatShortHash } from "../lib/cardano";
import type { LabeledStream, SandboxTreasurySnapshot } from "../types";
import { CreateStreamModal, type NewStreamInput } from "./CreateStreamModal";
import { EarlyCancelModal } from "./EarlyCancelModal";
import { LiveStreamCounter } from "./LiveAdaCounter";

type PayrollTreasuryViewProps = {
  streams: LabeledStream[];
  treasury: SandboxTreasurySnapshot;
  protocolParams: StreamProtocolParams;
  onCreateStreams: (streams: NewStreamInput[]) => Promise<void>;
  onCancelEarly: (stream: LabeledStream) => Promise<void>;
  onDepositTreasury: (amountLovelace: bigint) => void;
  onSimulateSiphon: () => void;
};

export function PayrollTreasuryView({
  streams,
  treasury,
  protocolParams,
  onCreateStreams,
  onCancelEarly,
  onDepositTreasury,
  onSimulateSiphon,
}: PayrollTreasuryViewProps) {
  const [createModalTab, setCreateModalTab] = useState<"single" | "batch" | null>(
    null,
  );
  const [cancelTarget, setCancelTarget] = useState<LabeledStream | null>(null);

  const periodUsedPct =
    treasury.maxSpendPerPeriod > 0n
      ? Math.min(
          100,
          Number(
            (treasury.periodSpentLovelace * 10_000n) / treasury.maxSpendPerPeriod,
          ) / 100,
        )
      : 0;

  const remainingCap =
    treasury.maxSpendPerPeriod > treasury.periodSpentLovelace
      ? treasury.maxSpendPerPeriod - treasury.periodSpentLovelace
      : 0n;

  return (
    <div className="space-y-6">
      {/* Corporate SmartWallet Treasury Desk */}
      <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[var(--bg-subtle)] text-[var(--ink-primary)]">
              <Vault className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
                  Corporate SmartWallet Treasury
                </h1>
                <span className="inline-flex items-center gap-1 rounded border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--accent-emerald)]">
                  <ShieldCheck className="h-3 w-3" />
                  payroll_guard verified
                </span>
              </div>
              <div className="font-mono-tabular mt-0.5 text-[12px] text-[var(--ink-muted)]">
                {formatShortHash(treasury.address, 14, 10)} · {treasury.multisigThreshold}-of-
                {treasury.multisigMembers} multisig floor (ContractsLibrary SmartWallet)
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDepositTreasury(5_000_000_000n)}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[12.5px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
            >
              +5,000 ADA deposit
            </button>
            <button
              type="button"
              onClick={() => setCreateModalTab("batch")}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[12.5px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" />
              CSV batch
            </button>
            <button
              type="button"
              onClick={() => setCreateModalTab("single")}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-cobalt)] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[var(--accent-cobalt-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Open stream
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="p-5">
            <div className="text-[12px] font-medium text-[var(--ink-muted)]">
              Treasury balance
            </div>
            <div className="font-mono-tabular mt-1.5 text-[26px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
              {Number(
                formatLovelaceAsAda(treasury.lovelaceBalance),
              ).toLocaleString("en-US", { maximumFractionDigits: 2 })}{" "}
              <span className="text-[14px] font-medium text-[var(--ink-muted)]">
                ADA
              </span>
            </div>
            <div className="mt-1 text-[12px] text-[var(--ink-secondary)]">
              Uses CIP-33 reference scripts for atomic payroll funding under 16 KB
            </div>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-[var(--ink-muted)]">
                {treasury.periodIntervalDays}-day spending cap
              </span>
              <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                {periodUsedPct.toFixed(1)}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className={`h-full rounded-full ${
                  periodUsedPct > 85
                    ? "bg-[var(--accent-amber)]"
                    : "bg-[var(--accent-cobalt)]"
                }`}
                style={{ width: `${periodUsedPct}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[12px]">
              <span className="font-mono-tabular text-[var(--ink-secondary)]">
                {Number(
                  formatLovelaceAsAda(treasury.periodSpentLovelace),
                ).toLocaleString("en-US", { maximumFractionDigits: 0 })}{" "}
                /{" "}
                {Number(
                  formatLovelaceAsAda(treasury.maxSpendPerPeriod),
                ).toLocaleString("en-US", { maximumFractionDigits: 0 })}{" "}
                ADA
              </span>
              <span className="font-mono-tabular font-medium text-[var(--accent-emerald)]">
                {Number(formatLovelaceAsAda(remainingCap)).toLocaleString("en-US", {
                  maximumFractionDigits: 0,
                })}{" "}
                left
              </span>
            </div>
            <div className="mt-1 text-[11.5px] text-[var(--ink-muted)]">
              Enforced on-chain by lovelace_spending_period_limit
            </div>
          </div>

          <div className="flex flex-col justify-between p-5">
            <div>
              <div className="text-[12px] font-medium text-[var(--ink-muted)]">
                Outflow isolation policy
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--ink-secondary)]">
                Withdraw-0 <code className="font-mono-tabular">payroll_guard</code>{" "}
                restricts every treasury spend to{" "}
                <code className="font-mono-tabular">stream_vault</code> and the
                protocol fee address.
              </p>
            </div>
            <button
              type="button"
              onClick={onSimulateSiphon}
              className="mt-3 inline-flex w-fit items-center gap-1.5 rounded border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent-amber)] hover:bg-amber-100/70"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Test siphon rejection
            </button>
          </div>
        </div>
      </section>

      {/* Outgoing Employer Streams Table */}
      <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Active payroll & retainer streams
            </h2>
            <p className="text-[12.5px] text-[var(--ink-muted)]">
              Live vested vs. unvested liabilities across all open stream vaults.
            </p>
          </div>
          <span className="font-mono-tabular text-[12px] font-medium text-[var(--ink-secondary)]">
            {streams.length} open vault{streams.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                <th className="px-5 py-2.5 font-semibold">Recipient / Stream</th>
                <th className="px-4 py-2.5 font-semibold">Department</th>
                <th className="px-4 py-2.5 font-semibold">Type</th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  Vested (live)
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  Unvested remainder
                </th>
                <th className="px-5 py-2.5 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {streams.map((s) => {
                const isEnded = Date.now() >= s.datum.endTime;
                return (
                  <tr
                    key={s.datum.streamId}
                    className="hover:bg-[var(--bg-canvas)]"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[var(--ink-primary)]">
                        {s.label}
                      </div>
                      <div className="font-mono-tabular text-[11.5px] text-[var(--ink-muted)]">
                        {s.beneficiaryDisplay}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-[var(--ink-secondary)]">
                      {s.department}
                    </td>
                    <td className="px-4 py-3.5">
                      {s.datum.cancellable ? (
                        <span className="rounded bg-blue-50 px-2 py-0.5 text-[11.5px] font-medium text-[var(--accent-cobalt)]">
                          Cancellable
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)]">
                          <Lock className="h-3 w-3" />
                          Irrevocable
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium text-[var(--ink-primary)]">
                      <LiveStreamCounter
                        stream={s}
                        field="vested"
                        showUnit={false}
                      />{" "}
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        ADA
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium text-[var(--ink-secondary)]">
                      <LiveStreamCounter
                        stream={s}
                        field="unvested"
                        showUnit={false}
                      />{" "}
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        ADA
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {s.datum.cancellable && !isEnded ? (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(s)}
                          className="inline-flex items-center gap-1 rounded border border-[var(--accent-crimson-border)] bg-[var(--accent-crimson-bg)] px-2.5 py-1 text-[12px] font-semibold text-[var(--accent-crimson)] hover:bg-red-100"
                        >
                          <Slash className="h-3 w-3" />
                          Early cancel
                        </button>
                      ) : (
                        <span className="text-[11.5px] text-[var(--ink-muted)]">
                          {isEnded ? "Completed" : "Protected"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <CreateStreamModal
        open={createModalTab !== null}
        initialTab={createModalTab ?? "single"}
        onClose={() => setCreateModalTab(null)}
        protocolParams={protocolParams}
        treasury={treasury}
        onSubmitStreams={onCreateStreams}
      />

      <EarlyCancelModal
        stream={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirmCancel={onCancelEarly}
      />
    </div>
  );
}
