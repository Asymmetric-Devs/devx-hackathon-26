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
import {
  formatShortHash,
  PREPROD_SETTINGS_ADDRESS,
  PREPROD_STREAM_VAULT_POLICY_ID,
} from "../lib/cardano";
import type { AppMode, LabeledStream, SandboxTreasurySnapshot } from "../types";
import { CreateStreamModal, type NewStreamInput } from "./CreateStreamModal";
import { EarlyCancelModal } from "./EarlyCancelModal";
import { LiveStreamCounter } from "./LiveAdaCounter";

type PayrollTreasuryViewProps = {
  mode: AppMode;
  connectedAddress?: string;
  connectedBalanceLovelace?: bigint;
  streams: LabeledStream[];
  treasury: SandboxTreasurySnapshot;
  protocolParams: StreamProtocolParams;
  onCreateStreams: (
    streams: NewStreamInput[],
    onProgress?: (stage: string) => void,
  ) => Promise<void>;
  onCancelEarly: (stream: LabeledStream) => Promise<void>;
  onDepositTreasury: (amountLovelace: bigint) => void;
  onSimulateSiphon: () => void;
};

export function PayrollTreasuryView({
  mode,
  connectedAddress,
  connectedBalanceLovelace,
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

  const totalLiveVaultLovelace = streams.reduce((acc, s) => {
    const qty = BigInt(
      s.utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0",
    );
    return acc + qty;
  }, 0n);

  return (
    <div className="space-y-6">
      {/* Corporate Treasury / Live Preprod Desk Header */}
      <section className="panel-chassis overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-contrast)] text-[var(--ink-on-dark)]">
              <Vault className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-[19px] font-bold tracking-[-0.025em] text-[var(--ink-primary)]">
                  {mode === "live"
                    ? locale === "es"
                      ? "Mesa de Nómina — Cardano Preprod"
                      : "Payroll Desk — Cardano Preprod"
                    : t.payroll.treasuryTitle}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-[var(--accent-emerald)] uppercase">
                  <ShieldCheck className="h-3 w-3" />
                  {mode === "live"
                    ? locale === "es"
                      ? "Plutus V3 en vivo"
                      : "Plutus V3 live"
                    : t.payroll.guardBadge}
                </span>
              </div>
              <div className="font-mono-tabular mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
                {mode === "live"
                  ? connectedAddress
                    ? `${formatShortHash(connectedAddress, 14, 10)} · ${locale === "es" ? "Billetera CIP-30 conectada" : "Connected CIP-30 wallet"}`
                    : locale === "es"
                      ? "Conecta tu billetera Lace para abrir o cancelar streams"
                      : "Connect your Lace wallet to open or cancel streams"
                  : `${formatShortHash(treasury.address, 14, 10)} · ${treasury.multisigThreshold}${locale === "es" ? "-de-" : "-of-"}${treasury.multisigMembers} ${t.payroll.multisigSuffix}`}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === "sandbox" ? (
              <button
                type="button"
                onClick={() => onDepositTreasury(5_000_000_000n)}
                className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-[11px] font-semibold text-[var(--ink-secondary)] uppercase transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                {t.payroll.depositBtn}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setCreateModalTab("batch")}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono-tabular text-[11px] font-semibold text-[var(--ink-primary)] uppercase transition-colors hover:bg-[var(--bg-canvas)]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--accent-chrono)]" />
              {t.payroll.csvBatchBtn}
            </button>
            <button
              type="button"
              onClick={() => setCreateModalTab("single")}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--accent-chrono)] bg-[var(--accent-chrono)] px-3.5 py-2 font-mono-tabular text-[11px] font-semibold text-white uppercase shadow-xs transition-all hover:bg-[var(--accent-chrono-hover)] active:translate-y-[0.5px]"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.payroll.openStreamBtn}
            </button>
          </div>
        </div>

        {mode === "live" ? (
          <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] md:grid-cols-3 md:divide-x md:divide-y-0">
            <div className="p-5">
              <div className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
                {locale === "es"
                  ? "Saldo disponible (Lace)"
                  : "Available wallet balance"}
              </div>
              <div className="font-mono-tabular mt-1.5 text-[28px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)]">
                {connectedBalanceLovelace !== undefined
                  ? Number(
                      formatLovelaceAsAda(connectedBalanceLovelace),
                    ).toLocaleString(numLocale, { maximumFractionDigits: 2 })
                  : "—"}{" "}
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                  tADA
                </span>
              </div>
              <div className="mt-1.5 text-[12px] text-[var(--ink-secondary)]">
                {locale === "es"
                  ? "Sin tope simulado: firmas directo desde tu wallet en Cardano Preprod"
                  : "No simulated cap: sign directly from your Preprod wallet"}
              </div>
            </div>

            <div className="p-5">
              <div className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
                {locale === "es"
                  ? "Bloqueado en stream_vault"
                  : "Locked in stream_vault"}
              </div>
              <div className="font-mono-tabular mt-1.5 text-[28px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)]">
                {Number(
                  formatLovelaceAsAda(totalLiveVaultLovelace),
                ).toLocaleString(numLocale, { maximumFractionDigits: 2 })}{" "}
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                  tADA
                </span>
              </div>
              <div className="font-mono-tabular mt-1.5 text-[11px] text-[var(--ink-muted)]">
                Policy {formatShortHash(PREPROD_STREAM_VAULT_POLICY_ID, 10, 8)}
              </div>
            </div>

            <div className="p-5">
              <div className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
                {locale === "es"
                  ? "Política Settings on-chain"
                  : "On-chain Settings policy"}
              </div>
              <div className="font-mono-tabular mt-1.5 text-[20px] font-semibold text-[var(--ink-primary)]">
                {(protocolParams.feeBps / 100).toFixed(2)}%{" "}
                <span className="text-[12px] font-normal text-[var(--ink-muted)]">
                  ({locale === "es" ? "mín" : "min"}{" "}
                  {(Number(protocolParams.minFeeLovelace) / 1_000_000).toFixed(1)}{" "}
                  ADA)
                </span>
              </div>
              <div className="font-mono-tabular mt-1.5 text-[11px] text-[var(--ink-muted)]">
                {formatShortHash(PREPROD_SETTINGS_ADDRESS, 14, 10)}
              </div>
            </div>
          </div>
        ) : (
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
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className={`h-full rounded-full ${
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
                className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-[7px] border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--accent-amber)] uppercase hover:opacity-85"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {t.payroll.testSiphonBtn}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Outgoing Employer Streams Table */}
      <section className="panel-chassis overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h2 className="font-display text-[16.5px] font-bold text-[var(--ink-primary)]">
              {t.payroll.activeTitle}
            </h2>
            <p className="text-[12.5px] text-[var(--ink-muted)]">
              {t.payroll.activeSub}
            </p>
          </div>
          <span className="font-mono-tabular rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] uppercase">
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
              {streams.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-[13.5px] text-[var(--ink-muted)]"
                  >
                    {mode === "live" && !connectedAddress
                      ? locale === "es"
                        ? "Conecta tu billetera de Cardano Preprod para ver o gestionar tus streams de nómina salientes."
                        : "Connect your Cardano Preprod wallet to view or manage your outgoing payroll streams."
                      : locale === "es"
                        ? "Todavía no hay streams salientes para esta billetera."
                        : "No outgoing streams found for this wallet yet."}
                  </td>
                </tr>
              ) : (
                streams.map((s) => {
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
                        <span className="rounded-[5px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-[var(--ink-primary)] uppercase">
                          {t.payroll.typeCancellable}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-medium text-[var(--ink-secondary)] uppercase">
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
                          className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--accent-crimson-border)] bg-[var(--accent-crimson-bg)] px-2.5 py-1 font-mono-tabular text-[11px] font-semibold whitespace-nowrap text-[var(--accent-crimson)] uppercase transition-opacity hover:opacity-85"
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
              })
              )}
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
