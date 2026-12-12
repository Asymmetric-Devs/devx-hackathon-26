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

import { useI18n } from "../i18n";
import { formatShortHash } from "../lib/cardano";
import type { AppMode, LabeledStream, SandboxTreasurySnapshot } from "../types";
import { CreateStreamModal, type NewStreamInput } from "./CreateStreamModal";
import { EarlyCancelModal } from "./EarlyCancelModal";
import { LiveStreamCounter } from "./LiveAdaCounter";

type PayrollTreasuryViewProps = {
  mode: AppMode;
  connectedAddress?: string;
  streams: LabeledStream[];
  treasury: SandboxTreasurySnapshot;
  protocolParams: StreamProtocolParams;
  onCreateStreams: (streams: NewStreamInput[]) => Promise<void>;
  onCancelEarly: (stream: LabeledStream) => Promise<void>;
  onDepositTreasury: (amountLovelace: bigint) => void;
  onSimulateSiphon: () => void;
};

export function PayrollTreasuryView({
  mode,
  connectedAddress,
  streams,
  treasury,
  protocolParams,
  onCreateStreams,
  onCancelEarly,
  onDepositTreasury,
  onSimulateSiphon,
}: PayrollTreasuryViewProps) {
  const { t, locale } = useI18n();
  const [createModalTab, setCreateModalTab] = useState<
    "single" | "batch" | null
  >(null);
  const [cancelTarget, setCancelTarget] = useState<LabeledStream | null>(null);
  const numLocale = locale === "es" ? "es-AR" : "en-US";

  const periodUsedPct =
    treasury.maxSpendPerPeriod > 0n
      ? Math.min(
          100,
          Number(
            (treasury.periodSpentLovelace * 10_000n) /
              treasury.maxSpendPerPeriod,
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
      <section className="border border-[var(--ink-primary)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center border border-[var(--ink-primary)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
              <Vault className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-[19px] font-bold tracking-[-0.025em] text-[var(--ink-primary)]">
                  {t.payroll.treasuryTitle}
                </h1>
                <span className="inline-flex items-center gap-1 border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-[var(--accent-emerald)] uppercase">
                  <ShieldCheck className="h-3 w-3" />
                  {t.payroll.guardBadge}
                </span>
              </div>
              <div className="font-mono-tabular mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
                {formatShortHash(treasury.address, 14, 10)} ·{" "}
                {treasury.multisigThreshold}
                {locale === "es" ? "-de-" : "-of-"}
                {treasury.multisigMembers} {t.payroll.multisigSuffix}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDepositTreasury(5_000_000_000n)}
              className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-[11px] font-semibold text-[var(--ink-secondary)] uppercase hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
            >
              {t.payroll.depositBtn}
            </button>
            <button
              type="button"
              onClick={() => setCreateModalTab("batch")}
              className="inline-flex items-center gap-1.5 border border-[var(--ink-primary)] bg-[var(--bg-surface)] px-3 py-2 font-mono-tabular text-[11px] font-semibold text-[var(--ink-primary)] uppercase hover:bg-[var(--bg-canvas)]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--accent-chrono)]" />
              {t.payroll.csvBatchBtn}
            </button>
            <button
              type="button"
              onClick={() => setCreateModalTab("single")}
              className="inline-flex items-center gap-1.5 border border-[var(--accent-chrono)] bg-[var(--accent-chrono)] px-3.5 py-2 font-mono-tabular text-[11px] font-semibold text-white uppercase hover:bg-[var(--accent-chrono-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.payroll.openStreamBtn}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="p-5">
            <div className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
              {t.payroll.balanceLabel}
            </div>
            <div className="font-mono-tabular mt-1.5 text-[28px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)]">
              {Number(
                formatLovelaceAsAda(treasury.lovelaceBalance),
              ).toLocaleString(numLocale, { maximumFractionDigits: 2 })}{" "}
              <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                ADA
              </span>
            </div>
            <div className="mt-1.5 text-[12px] text-[var(--ink-secondary)]">
              {t.payroll.balanceHint}
            </div>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.06em] text-[var(--ink-muted)] uppercase">
                {treasury.periodIntervalDays}
                {t.payroll.capSuffix}
              </span>
              <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                {periodUsedPct.toFixed(1)}%
              </span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden bg-[var(--bg-subtle)]">
              <div
                className={`h-full ${
                  periodUsedPct > 85
                    ? "bg-[var(--accent-chrono)]"
                    : "bg-[var(--ink-primary)]"
                }`}
                style={{ width: `${periodUsedPct}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[12px]">
              <span className="font-mono-tabular text-[var(--ink-secondary)]">
                {Number(
                  formatLovelaceAsAda(treasury.periodSpentLovelace),
                ).toLocaleString(numLocale, { maximumFractionDigits: 0 })}{" "}
                /{" "}
                {Number(
                  formatLovelaceAsAda(treasury.maxSpendPerPeriod),
                ).toLocaleString(numLocale, { maximumFractionDigits: 0 })}{" "}
                ADA
              </span>
              <span className="font-mono-tabular font-semibold text-[var(--accent-emerald)]">
                {Number(formatLovelaceAsAda(remainingCap)).toLocaleString(
                  numLocale,
                  {
                    maximumFractionDigits: 0,
                  },
                )}{" "}
                {t.payroll.leftSuffix}
              </span>
            </div>
            <div className="mt-1 text-[11.5px] text-[var(--ink-muted)]">
              {t.payroll.capHint}
            </div>
          </div>

          <div className="flex flex-col justify-between p-5">
            <div>
              <div className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
                {t.payroll.policyLabel}
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--ink-secondary)]">
                {t.payroll.policyBody1}{" "}
                <code className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                  payroll_guard
                </code>{" "}
                {t.payroll.policyBody2}{" "}
                <code className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                  stream_vault
                </code>{" "}
                {t.payroll.policyBody3}
              </p>
            </div>
            <button
              type="button"
              onClick={onSimulateSiphon}
              className="mt-3 inline-flex w-fit items-center gap-1.5 border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--accent-amber)] uppercase hover:opacity-85"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {t.payroll.testSiphonBtn}
            </button>
          </div>
        </div>
      </section>

      {/* Outgoing Employer Streams Table */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h2 className="font-display text-[16.5px] font-bold text-[var(--ink-primary)]">
              {t.payroll.activeTitle}
            </h2>
            <p className="text-[12.5px] text-[var(--ink-muted)]">
              {t.payroll.activeSub}
            </p>
          </div>
          <span className="font-mono-tabular border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] uppercase">
            {streams.length}{" "}
            {streams.length === 1
              ? t.payroll.openVaultSingular
              : t.payroll.openVaultPlural}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono-tabular text-[10.5px] text-[var(--ink-secondary)] uppercase">
                <th className="px-5 py-2.5 font-semibold">
                  {t.payroll.colRecipient}
                </th>
                <th className="px-4 py-2.5 font-semibold">
                  {t.payroll.colDept}
                </th>
                <th className="px-4 py-2.5 font-semibold">
                  {t.payroll.colType}
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  {t.payroll.colVested}
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  {t.payroll.colUnvested}
                </th>
                <th className="px-5 py-2.5 text-right font-semibold">
                  {t.payroll.colAction}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {streams.map((s) => {
                const isEnded = Date.now() >= s.datum.endTime;
                return (
                  <tr
                    key={s.datum.streamId}
                    className="hover:bg-[var(--bg-canvas)]/70"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-display font-bold text-[var(--ink-primary)]">
                        {s.label}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                        {s.beneficiaryDisplay}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-[var(--ink-secondary)]">
                      {s.department}
                    </td>
                    <td className="px-4 py-3.5">
                      {s.datum.cancellable ? (
                        <span className="border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-[var(--ink-primary)] uppercase">
                          {t.payroll.typeCancellable}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-medium text-[var(--ink-secondary)] uppercase">
                          <Lock className="h-3 w-3" />
                          {t.payroll.typeIrrevocable}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold text-[var(--ink-primary)]">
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
                          className="inline-flex items-center gap-1 border border-[var(--accent-crimson-border)] bg-[var(--accent-crimson-bg)] px-2.5 py-1 font-mono-tabular text-[11px] font-semibold text-[var(--accent-crimson)] uppercase hover:opacity-85"
                        >
                          <Slash className="h-3 w-3" />
                          {t.payroll.earlyCancelBtn}
                        </button>
                      ) : (
                        <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)] uppercase">
                          {isEnded
                            ? t.payroll.statusCompleted
                            : t.payroll.statusProtected}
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
        mode={mode}
        connectedAddress={connectedAddress}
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
