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

import {
  type ParsedPayrollRow,
  parsePayrollCsv,
  SAMPLE_BATCH_CSV,
} from "../lib/csvPayroll";
import type { SandboxTreasurySnapshot } from "../types";

export type NewStreamInput = {
  label: string;
  department: string;
  beneficiaryAddress: string;
  amountLovelace: bigint;
  durationDays: number;
  cliffDays: number;
  cancellable: boolean;
  fundFromTreasury: boolean;
};

type CreateStreamModalProps = {
  open: boolean;
  initialTab?: "single" | "batch";
  onClose: () => void;
  protocolParams: StreamProtocolParams;
  treasury: SandboxTreasurySnapshot;
  onSubmitStreams: (streams: NewStreamInput[]) => Promise<void>;
};

export function CreateStreamModal({
  open,
  initialTab = "single",
  onClose,
  protocolParams,
  treasury,
  onSubmitStreams,
}: CreateStreamModalProps) {
  const [tab, setTab] = useState<"single" | "batch">(initialTab);
  const [label, setLabel] = useState("Core Engineer — Monthly Stream");
  const [department, setDepartment] = useState("Engineering");
  const [beneficiaryAddress, setBeneficiaryAddress] = useState(
    "addr_test1qz8k5m9p2r4t6v8w0y2z4a6c8e0g2i4k6m8p0r2t4v6w8y0z2a4c6e8g0i",
  );
  const [amountAda, setAmountAda] = useState("1500");
  const [durationDays, setDurationDays] = useState("30");
  const [cliffDays, setCliffDays] = useState("0");
  const [cancellable, setCancellable] = useState(true);
  const [fundFromTreasury, setFundFromTreasury] = useState(true);
  const [csvText, setCsvText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
    }
  }, [open, initialTab]);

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

  const exceedsPeriodCap =
    fundFromTreasury && totalRequested > remainingPeriodBudget;
  const exceedsBalance =
    fundFromTreasury && totalRequested > treasury.lovelaceBalance;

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
      setError(
        "Protocol Settings currently have pause_protocol = True. New stream openings are blocked on-chain.",
      );
      return;
    }

    if (tab === "single") {
      const dur = Number(durationDays);
      const cliff = Number(cliffDays);
      if (!beneficiaryAddress.trim().startsWith("addr")) {
        setError("Enter a valid Bech32 Cardano address (addr_test1... or addr1...).");
        return;
      }
      if (singleLovelace < 2_000_000n) {
        setError("Stream amount must be at least 2 ADA.");
        return;
      }
      if (!Number.isFinite(dur) || dur <= 0) {
        setError("Duration must be greater than 0 days.");
        return;
      }
      if (!Number.isFinite(cliff) || cliff < 0 || cliff > dur) {
        setError("Cliff must be between 0 and duration days.");
        return;
      }
      if (exceedsPeriodCap) {
        setError(
          `Blocked by SmartWallet lovelace_spending_period_limit: requested ${formatLovelaceAsAda(totalRequested)} ADA exceeds remaining period cap (${formatLovelaceAsAda(remainingPeriodBudget)} ADA).`,
        );
        return;
      }
      if (exceedsBalance) {
        setError("Insufficient Corporate SmartWallet treasury balance.");
        return;
      }

      setSubmitting(true);
      try {
        await onSubmitStreams([
          {
            label: label.trim() || "Continuous Payroll Stream",
            department: department.trim() || "Operations",
            beneficiaryAddress: beneficiaryAddress.trim(),
            amountLovelace: singleLovelace,
            durationDays: dur,
            cliffDays: cliff,
            cancellable,
            fundFromTreasury,
          },
        ]);
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to open stream.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Batch CSV submit
    if (parsedBatch.length === 0) {
      setError("Paste CSV rows or load the sample payroll batch first.");
      return;
    }
    if (batchSummary.invalidCount > 0) {
      setError(
        `Fix ${batchSummary.invalidCount} invalid CSV row(s) before opening the batch.`,
      );
      return;
    }
    if (exceedsPeriodCap) {
      setError(
        `Batch total (${formatLovelaceAsAda(totalRequested)} ADA) exceeds remaining SmartWallet period allowance (${formatLovelaceAsAda(remainingPeriodBudget)} ADA).`,
      );
      return;
    }
    if (exceedsBalance) {
      setError("Insufficient Corporate SmartWallet treasury balance for batch.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitStreams(
        parsedBatch.map((r) => ({
          label: r.label,
          department: "Batch Payroll",
          beneficiaryAddress: r.beneficiaryAddress,
          amountLovelace: r.amountLovelace,
          durationDays: r.durationDays,
          cliffDays: r.cliffDays,
          cancellable: r.cancellable,
          fundFromTreasury,
        })),
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open batch.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-stream-title"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h2
              id="create-stream-title"
              className="text-[16px] font-semibold text-[var(--ink-primary)]"
            >
              Open continuous payroll stream
            </h2>
            <p className="text-[12px] text-[var(--ink-muted)]">
              Mints a unique 1-of-1 stream_id NFT and attaches an on-chain FeeReceipt output.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-[13px]">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-[12.5px]">
              <button
                type="button"
                onClick={() => {
                  setTab("single");
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-semibold ${
                  tab === "single"
                    ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Single stream
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("batch");
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-semibold ${
                  tab === "batch"
                    ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                CSV batch payroll
              </button>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={fundFromTreasury}
                onChange={(e) => setFundFromTreasury(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-[var(--accent-cobalt)]"
              />
              Fund via SmartWallet Treasury
            </label>
          </div>

          {error ? (
            <div className="flex items-start gap-2 rounded-md border border-[var(--accent-crimson-border)] bg-[var(--accent-crimson-bg)] p-3 text-[12.5px] text-[var(--accent-crimson)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {tab === "single" ? (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    Stream description
                  </span>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[13px]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    Team / cost center
                  </span>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[13px]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  Beneficiary Cardano address (Bech32)
                </span>
                <input
                  type="text"
                  value={beneficiaryAddress}
                  onChange={(e) => setBeneficiaryAddress(e.target.value)}
                  placeholder="addr_test1..."
                  className="font-mono-tabular w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[12px]"
                />
              </label>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    Total ADA
                  </span>
                  <input
                    type="number"
                    min="2"
                    step="any"
                    value={amountAda}
                    onChange={(e) => setAmountAda(e.target.value)}
                    className="font-mono-tabular w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[13px]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    Duration (days)
                  </span>
                  <input
                    type="number"
                    min="1"
                    value={durationDays}
                    onChange={(e) => setDurationDays(e.target.value)}
                    className="font-mono-tabular w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[13px]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                    Cliff (days)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={cliffDays}
                    onChange={(e) => setCliffDays(e.target.value)}
                    className="font-mono-tabular w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[13px]"
                  />
                </label>
              </div>

              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={cancellable}
                    onChange={(e) => setCancellable(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[var(--accent-cobalt)]"
                  />
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                      Cancellable payroll stream
                    </div>
                    <div className="text-[12px] text-[var(--ink-secondary)]">
                      {cancellable
                        ? "Employer may terminate early using a finite upper_bound; 100% of accrued wages are guaranteed to the employee via CancelPayoutReceipt."
                        : "Irrevocable grant: funds cannot be cancelled early by the employer before recovery_time."}
                    </div>
                  </div>
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] text-[var(--ink-secondary)]">
                  Columns:{" "}
                  <code className="font-mono-tabular text-[11.5px]">
                    label,beneficiary_address,amount_ada,duration_days,cliff_days,cancellable
                  </code>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCsvText(SAMPLE_BATCH_CSV)}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--accent-cobalt)] hover:bg-[var(--bg-subtle)]"
                  >
                    Load 3-person sample
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]">
                    <Upload className="h-3 w-3" />
                    Upload CSV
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
                placeholder="Paste CSV rows here or click 'Load 3-person sample'..."
                className="font-mono-tabular w-full rounded-md border border-[var(--border-hairline)] p-3 text-[11.5px]"
              />

              {parsedBatch.length > 0 ? (
                <div className="overflow-x-auto rounded-md border border-[var(--border-hairline)]">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                        <th className="px-3 py-2 font-semibold">Stream</th>
                        <th className="px-3 py-2 font-semibold">Amount</th>
                        <th className="px-3 py-2 font-semibold">Schedule</th>
                        <th className="px-3 py-2 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {parsedBatch.map((row) => (
                        <tr key={row.lineNumber}>
                          <td className="px-3 py-2 font-medium text-[var(--ink-primary)]">
                            {row.label}
                          </td>
                          <td className="font-mono-tabular px-3 py-2">
                            {row.amountAda.toLocaleString("en-US")} ADA
                          </td>
                          <td className="px-3 py-2 text-[var(--ink-secondary)]">
                            {row.durationDays}d
                            {row.cliffDays > 0 ? ` (${row.cliffDays}d cliff)` : ""}
                            {!row.cancellable ? " · Irrevocable" : ""}
                          </td>
                          <td className="px-3 py-2">
                            {row.error ? (
                              <span className="text-[var(--accent-crimson)]">
                                {row.error}
                              </span>
                            ) : (
                              <span className="text-[var(--accent-emerald)]">
                                Ready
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
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
            <div className="mb-2 flex items-center justify-between text-[12px] font-semibold text-[var(--ink-primary)]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                On-chain Settings fee & treasury check
              </span>
              <span className="font-mono-tabular text-[var(--ink-muted)]">
                {(protocolParams.feeBps / 100).toFixed(2)}% (min{" "}
                {(Number(protocolParams.minFeeLovelace) / 1_000_000).toFixed(1)} ADA)
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[12.5px]">
              <div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Stream principal
                </div>
                <div className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                  {formatLovelaceAsAda(
                    tab === "single" ? singleLovelace : batchSummary.totalPrincipal,
                  )}{" "}
                  ADA
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Protocol FeeReceipt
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
                  Total outflow
                </div>
                <div className="font-mono-tabular font-semibold text-[var(--accent-cobalt)]">
                  {formatLovelaceAsAda(totalRequested)} ADA
                </div>
              </div>
            </div>
            {exceedsPeriodCap ? (
              <div className="mt-2 text-[12px] font-medium text-[var(--accent-crimson)]">
                Exceeds remaining SmartWallet period allowance (
                {formatLovelaceAsAda(remainingPeriodBudget)} ADA left).
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[var(--border-hairline)] px-4 py-2 text-[12.5px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                (tab === "batch" &&
                  parsedBatch.filter((r) => !r.error).length === 0)
              }
              className="rounded-md bg-[var(--accent-cobalt)] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[var(--accent-cobalt-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? "Building transaction..."
                : tab === "single"
                  ? "Open stream"
                  : `Open ${parsedBatch.filter((r) => !r.error).length} batch stream(s)`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
