import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  FileSpreadsheet,
  Plus,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import {
  computeProtocolFee,
  formatLovelaceAsAda,
  type StreamProtocolParams,
} from "devx-hackathon-26-off-chain";

import { useI18n } from "../i18n";
import { formatWalletError } from "../lib/cardano";
import {
  type ParsedPayrollRow,
  parsePayrollCsv,
  SAMPLE_BATCH_CSV,
} from "../lib/csvPayroll";
import type { AppMode, SandboxTreasurySnapshot } from "../types";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

export type NewStreamInput = {
  label: string;
  department: string;
  beneficiaryAddress: string;
  amountLovelace: bigint;
  durationMs: number;
  cliffMs: number;
  cancellable: boolean;
  fundFromTreasury: boolean;
};

type CreateStreamModalProps = {
  open: boolean;
  mode: AppMode;
  connectedAddress?: string;
  initialTab?: "single" | "batch";
  onClose: () => void;
  protocolParams: StreamProtocolParams;
  treasury: SandboxTreasurySnapshot;
  onSubmitStreams: (
    streams: NewStreamInput[],
    onProgress?: (stage: string) => void,
  ) => Promise<void>;
};

export function CreateStreamModal({
  open,
  mode,
  connectedAddress,
  initialTab = "single",
  onClose,
  protocolParams,
  treasury,
  onSubmitStreams,
}: CreateStreamModalProps) {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<"single" | "batch">(initialTab);
  const [durationUnit, setDurationUnit] = useState<"days" | "minutes">(() =>
    mode === "live" ? "minutes" : "days",
  );
  const [label, setLabel] = useState("Core Engineer — Monthly Stream");
  const [department, setDepartment] = useState("Engineering");
  const [beneficiaryAddress, setBeneficiaryAddress] = useState(
    "addr_test1qz8k5m9p2r4t6v8w0y2z4a6c8e0g2i4k6m8p0r2t4v6w8y0z2a4c6e8g0i",
  );
  const [amountAda, setAmountAda] = useState("20");
  const [durationValue, setDurationValue] = useState("30");
  const [cliffValue, setCliffValue] = useState("0");
  const [cancellable, setCancellable] = useState(true);
  const [fundFromTreasury, setFundFromTreasury] = useState(true);
  const [csvText, setCsvText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [progressStage, setProgressStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const numLocale = locale === "es" ? "es-AR" : "en-US";

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      if (mode === "live") {
        setDurationUnit("minutes");
        setDurationValue("5");
        setCliffValue("0");
        setAmountAda("20");
        setFundFromTreasury(false);
        setBeneficiaryAddress((prev) =>
          prev.startsWith("addr_test1qz8k5m9p2r4t6v8") ? "" : prev,
        );
      } else {
        setDurationUnit("days");
        setDurationValue("30");
        setCliffValue("0");
        setAmountAda("1500");
        setFundFromTreasury(true);
      }
    }
  }, [open, initialTab, mode]);

  const parsedBatch: ParsedPayrollRow[] = useMemo(
    () => (tab === "batch" ? parsePayrollCsv(csvText) : []),
    [tab, csvText],
  );

  const singleLovelace = useMemo(() => {
    const val = Number(amountAda);
    if (!Number.isFinite(val) || val <= 0) return 0n;
    return BigInt(Math.round(val * 1_000_000));
  }, [amountAda]);

  const singleFee = useMemo(() => {
    if (singleLovelace <= 0n) return 0n;
    return computeProtocolFee(
      [{ policyId: "", assetName: "", total: singleLovelace }],
      protocolParams.feeBps,
      protocolParams.minFeeLovelace,
    );
  }, [singleLovelace, protocolParams]);

  const batchSummary = useMemo(() => {
    let totalPrincipal = 0n;
    let totalFees = 0n;
    let invalidCount = 0;
    for (const row of parsedBatch) {
      if (row.error) {
        invalidCount += 1;
        continue;
      }
      totalPrincipal += row.amountLovelace;
      totalFees += computeProtocolFee(
        [{ policyId: "", assetName: "", total: row.amountLovelace }],
        protocolParams.feeBps,
        protocolParams.minFeeLovelace,
      );
    }
    return { totalPrincipal, totalFees, invalidCount };
  }, [parsedBatch, protocolParams]);

  if (!open) return null;

  const remainingPeriodBudget =
    treasury.maxSpendPerPeriod > treasury.periodSpentLovelace
      ? treasury.maxSpendPerPeriod - treasury.periodSpentLovelace
      : 0n;

  const totalRequested =
    tab === "single"
      ? singleLovelace + singleFee
      : batchSummary.totalPrincipal + batchSummary.totalFees;

  const isSandboxTreasury = mode === "sandbox" && fundFromTreasury;
  const exceedsPeriodCap =
    isSandboxTreasury && totalRequested > remainingPeriodBudget;
  const exceedsBalance =
    isSandboxTreasury && totalRequested > treasury.lovelaceBalance;
  const validBatchCount = parsedBatch.filter((r) => !r.error).length;

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setCsvText(reader.result);
    };
    reader.readAsText(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (protocolParams.pauseProtocol) {
      setError(t.createModal.errPaused);
      return;
    }

    if (tab === "single") {
      const dur = Number(durationValue);
      const cliff = Number(cliffValue);
      const unitMs = durationUnit === "minutes" ? MINUTE_MS : DAY_MS;
      if (!beneficiaryAddress.trim().startsWith("addr")) {
        setError(t.createModal.errAddr);
        return;
      }
      if (singleLovelace < 2_000_000n) {
        setError(t.createModal.errMinAda);
        return;
      }
      if (!Number.isFinite(dur) || dur <= 0) {
        setError(t.createModal.errDurationMin);
        return;
      }
      if (!Number.isFinite(cliff) || cliff < 0 || cliff > dur) {
        setError(t.createModal.errCliffRange);
        return;
      }
      if (exceedsPeriodCap) {
        setError(
          `${t.createModal.errCapPrefix} ${formatLovelaceAsAda(totalRequested)} ${t.createModal.errCapMid}${formatLovelaceAsAda(remainingPeriodBudget)} ${t.createModal.errCapEnd}`,
        );
        return;
      }
      if (exceedsBalance) {
        setError(t.createModal.errBalance);
        return;
      }

      setSubmitting(true);
      setProgressStage(null);
      try {
        await onSubmitStreams(
          [
            {
              label: label.trim() || "Continuous Payroll Stream",
              department: department.trim() || "Operations",
              beneficiaryAddress: beneficiaryAddress.trim(),
              amountLovelace: singleLovelace,
              durationMs: Math.round(dur * unitMs),
              cliffMs: Math.round(cliff * unitMs),
              cancellable,
              fundFromTreasury: isSandboxTreasury,
            },
          ],
          setProgressStage,
        );
        onClose();
      } catch (err) {
        setError(formatWalletError(err, "Failed to open stream."));
      } finally {
        setSubmitting(false);
        setProgressStage(null);
      }
      return;
    }

    if (parsedBatch.length === 0) {
      setError(t.createModal.errEmptyCsv);
      return;
    }
    if (batchSummary.invalidCount > 0) {
      setError(
        `${t.createModal.errInvalidCsv1} ${batchSummary.invalidCount} ${t.createModal.errInvalidCsv2}`,
      );
      return;
    }
    if (exceedsPeriodCap) {
      setError(
        `${t.createModal.errBatchCap1}${formatLovelaceAsAda(totalRequested)} ${t.createModal.errBatchCap2}${formatLovelaceAsAda(remainingPeriodBudget)} ${t.createModal.errBatchCap3}`,
      );
      return;
    }
    if (exceedsBalance) {
      setError(t.createModal.errBatchBalance);
      return;
    }

    setSubmitting(true);
    setProgressStage(null);
    try {
      await onSubmitStreams(
        parsedBatch.map((r) => ({
          label: r.label,
          department: "Batch Payroll",
          beneficiaryAddress: r.beneficiaryAddress,
          amountLovelace: r.amountLovelace,
          durationMs: Math.round(r.durationDays * DAY_MS),
          cliffMs: Math.round(r.cliffDays * DAY_MS),
          cancellable: r.cancellable,
          fundFromTreasury: isSandboxTreasury,
        })),
        setProgressStage,
      );
      onClose();
    } catch (err) {
      setError(formatWalletError(err, "Failed to open batch."));
    } finally {
      setSubmitting(false);
      setProgressStage(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[2px] sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-stream-title"
        className="instrument-shell my-auto max-h-[88vh] w-full max-w-2xl overflow-y-auto text-[var(--ink-primary)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h2
              id="create-stream-title"
              className="font-display text-[17px] font-bold text-[var(--ink-primary)]"
            >
              {t.createModal.title}
            </h2>
            <p className="text-[12px] text-[var(--ink-muted)]">
              {t.createModal.sub}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-[13px]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 font-mono-tabular text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setTab("single");
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 font-semibold uppercase transition-colors ${
                  tab === "single"
                    ? "bg-[var(--ink-primary)] text-[var(--bg-surface)] shadow-xs"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                {t.createModal.tabSingle}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("batch");
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 font-semibold uppercase transition-colors ${
                  tab === "batch"
                    ? "bg-[var(--ink-primary)] text-[var(--bg-surface)] shadow-xs"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {t.createModal.tabBatch}
              </button>
            </div>

            {mode === "sandbox" ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-[var(--ink-secondary)]">
                <input
                  type="checkbox"
                  checked={fundFromTreasury}
                  onChange={(e) => setFundFromTreasury(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-cobalt)]"
                />
                {t.createModal.fundViaTreasury}
              </label>
            ) : (
              <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                {t.createModal.liveWalletHint}
              </span>
            )}
          </div>

          {error ? (
            <div className="flex items-start gap-2 rounded-sm border border-[var(--accent-crimson-border)] bg-[var(--accent-crimson-bg)] p-3 text-[12.5px] text-[var(--accent-crimson)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {tab === "single" ? (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    {t.createModal.labelDesc}
                  </span>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-primary)]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    {t.createModal.labelDept}
                  </span>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-primary)]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 flex items-center justify-between text-[12px] font-medium text-[var(--ink-secondary)]">
                  <span>{t.createModal.labelBeneficiary}</span>
                  {connectedAddress ? (
                    <button
                      type="button"
                      onClick={() => setBeneficiaryAddress(connectedAddress)}
                      className="font-mono-tabular text-[11px] font-semibold text-[var(--accent-chrono)] hover:underline"
                    >
                      {t.createModal.useMyWallet}
                    </button>
                  ) : null}
                </span>
                <input
                  type="text"
                  value={beneficiaryAddress}
                  onChange={(e) => setBeneficiaryAddress(e.target.value)}
                  placeholder="addr_test1..."
                  className="font-mono-tabular w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] text-[var(--ink-primary)]"
                />
              </label>

              <div className="flex items-center justify-end">
                <div className="inline-flex rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 font-mono-tabular text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => {
                      setDurationUnit("minutes");
                      setDurationValue("5");
                      setCliffValue("0");
                    }}
                    className={`rounded-[5px] px-2.5 py-1 font-semibold uppercase transition-colors ${
                      durationUnit === "minutes"
                        ? "bg-[var(--ink-primary)] text-[var(--bg-surface)] shadow-xs"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {t.createModal.unitMinutes}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDurationUnit("days");
                      setDurationValue("30");
                      setCliffValue("0");
                    }}
                    className={`rounded-[5px] px-2.5 py-1 font-semibold uppercase transition-colors ${
                      durationUnit === "days"
                        ? "bg-[var(--ink-primary)] text-[var(--bg-surface)] shadow-xs"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {t.createModal.unitDays}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    {t.createModal.labelTotalAda}
                  </span>
                  <input
                    type="number"
                    min="2"
                    step="any"
                    value={amountAda}
                    onChange={(e) => setAmountAda(e.target.value)}
                    className="font-mono-tabular w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-primary)]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    {durationUnit === "minutes"
                      ? t.createModal.labelDurationMinutes
                      : t.createModal.labelDurationDays}
                  </span>
                  <input
                    type="number"
                    min="1"
                    value={durationValue}
                    onChange={(e) => setDurationValue(e.target.value)}
                    className="font-mono-tabular w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-primary)]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    {durationUnit === "minutes"
                      ? t.createModal.labelCliffMinutes
                      : t.createModal.labelCliffDays}
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={cliffValue}
                    onChange={(e) => setCliffValue(e.target.value)}
                    className="font-mono-tabular w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-primary)]"
                  />
                </label>
              </div>

              <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={cancellable}
                    onChange={(e) => setCancellable(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-cobalt)]"
                  />
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                      {t.createModal.cancellableTitle}
                    </div>
                    <div className="text-[12px] text-[var(--ink-secondary)]">
                      {cancellable
                        ? t.createModal.cancellableDescOn
                        : t.createModal.cancellableDescOff}
                    </div>
                  </div>
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] text-[var(--ink-secondary)]">
                  {t.createModal.columnsPrefix}{" "}
                  <code className="font-mono-tabular text-[11px]">
                    label,beneficiary_address,amount_ada,duration_days,cliff_days,cancellable
                  </code>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCsvText(SAMPLE_BATCH_CSV)}
                    className="rounded-sm border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[12px] font-semibold text-[var(--accent-cobalt)] hover:bg-[var(--bg-subtle)]"
                  >
                    {t.createModal.loadSample}
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[12px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]">
                    <Upload className="h-3 w-3" />
                    {t.createModal.uploadCsv}
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={(e) => handleFileUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>

              <textarea
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={t.createModal.csvPlaceholder}
                className="font-mono-tabular w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[11.5px] text-[var(--ink-primary)]"
              />

              {parsedBatch.length > 0 ? (
                <div className="overflow-x-auto rounded-sm border border-[var(--border-hairline)]">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-mono-tabular text-[11px] text-[var(--ink-secondary)] uppercase">
                        <th className="px-3 py-2 font-semibold">
                          {t.createModal.colStream}
                        </th>
                        <th className="px-3 py-2 font-semibold">
                          {t.createModal.colAmount}
                        </th>
                        <th className="px-3 py-2 font-semibold">
                          {t.createModal.colSchedule}
                        </th>
                        <th className="px-3 py-2 font-semibold">
                          {t.createModal.colStatus}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {parsedBatch.map((row) => (
                        <tr key={row.lineNumber}>
                          <td className="px-3 py-2 font-medium text-[var(--ink-primary)]">
                            {row.label}
                          </td>
                          <td className="font-mono-tabular px-3 py-2">
                            {row.amountAda.toLocaleString(numLocale)} ADA
                          </td>
                          <td className="px-3 py-2 text-[var(--ink-secondary)]">
                            {row.durationDays}
                            {t.common.daysShort}
                            {row.cliffDays > 0
                              ? ` (${row.cliffDays}${t.common.daysShort} ${t.createModal.cliffSuffix})`
                              : ""}
                            {!row.cancellable
                              ? ` · ${t.payroll.typeIrrevocable}`
                              : ""}
                          </td>
                          <td className="px-3 py-2">
                            {row.error ? (
                              <span className="text-[var(--accent-crimson)]">
                                {row.error}
                              </span>
                            ) : (
                              <span className="text-[var(--accent-emerald)]">
                                {t.createModal.statusReady}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          )}

          {/* On-Chain Settlement & Fee Preview */}
          <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
            <div className="mb-2 flex items-center justify-between text-[12px] font-semibold text-[var(--ink-primary)]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                {t.createModal.feeHeader}
              </span>
              <span className="font-mono-tabular text-[var(--ink-muted)]">
                {(protocolParams.feeBps / 100).toFixed(2)}% (
                {t.topbar.minFeePrefix}{" "}
                {(Number(protocolParams.minFeeLovelace) / 1_000_000).toFixed(1)}{" "}
                ADA)
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[12.5px]">
              <div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {t.createModal.principalLabel}
                </div>
                <div className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                  {formatLovelaceAsAda(
                    tab === "single"
                      ? singleLovelace
                      : batchSummary.totalPrincipal,
                  )}{" "}
                  ADA
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {t.createModal.feeReceiptLabel}
                </div>
                <div className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                  {formatLovelaceAsAda(
                    tab === "single" ? singleFee : batchSummary.totalFees,
                  )}{" "}
                  ADA
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {t.createModal.totalOutflowLabel}
                </div>
                <div className="font-mono-tabular font-semibold text-[var(--accent-cobalt)]">
                  {formatLovelaceAsAda(totalRequested)} ADA
                </div>
              </div>
            </div>
            {exceedsPeriodCap ? (
              <div className="mt-2 text-[12px] font-medium text-[var(--accent-crimson)]">
                {t.createModal.exceedsCapInline}
                {formatLovelaceAsAda(remainingPeriodBudget)}{" "}
                {t.createModal.leftInline}
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[7px] border border-[var(--border-hairline)] px-4 py-2 font-mono-tabular text-[11.5px] font-semibold text-[var(--ink-secondary)] uppercase transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || (tab === "batch" && validBatchCount === 0)}
              className="rounded-[7px] border border-[var(--accent-chrono)] bg-[var(--accent-chrono)] px-5 py-2 font-mono-tabular text-[11.5px] font-semibold text-white uppercase shadow-xs transition-all hover:bg-[var(--accent-chrono-hover)] active:translate-y-[0.5px] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting
                ? (progressStage ?? t.createModal.submitting)
                : tab === "single"
                  ? t.createModal.submitSingle
                  : `${t.createModal.submitBatchPrefix} ${validBatchCount} ${t.createModal.submitBatchSuffix}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
