import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck, X } from "lucide-react";
import {
  computeCancelOwedBundle,
  formatLovelaceAsAda,
} from "devx-hackathon-26-off-chain";

import { formatShortHash } from "../lib/cardano";
import type { LabeledStream } from "../types";

type EarlyCancelModalProps = {
  stream: LabeledStream | null;
  onClose: () => void;
  onConfirmCancel: (stream: LabeledStream) => Promise<void>;
};

export function EarlyCancelModal({
  stream,
  onClose,
  onConfirmCancel,
}: EarlyCancelModalProps) {
  const [submitting, setSubmitting] = useState(false);

  const split = useMemo(() => {
    if (!stream) return null;
    // Matches on-chain CancelEarly reading finite validity_range.upper_bound (+2m TTL)
    const cancelUpperBound = Math.min(Date.now() + 120_000, stream.datum.endTime - 2000);
    const currentLovelace = BigInt(
      stream.utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0",
    );
    const owedList = computeCancelOwedBundle(
      stream.datum,
      stream.utxo.output.amount,
      cancelUpperBound,
    );
    const owedLovelace = owedList.find((a) => a.policyId === "")?.total ?? 0n;
    const employerRefund =
      currentLovelace > owedLovelace ? currentLovelace - owedLovelace : 0n;
    return {
      cancelUpperBound,
      currentLovelace,
      owedLovelace,
      employerRefund,
      beforeCliff: cancelUpperBound < stream.datum.cliffTime,
    };
  }, [stream]);

  if (!stream || !split) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onConfirmCancel(stream);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="early-cancel-title"
        className="w-full max-w-lg rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[var(--accent-crimson)]" />
            <h2
              id="early-cancel-title"
              className="text-[15.5px] font-semibold text-[var(--ink-primary)]"
            >
              Confirm early stream cancellation
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-[13px]">
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
            <div className="font-semibold text-[var(--ink-primary)]">
              {stream.label}
            </div>
            <div className="font-mono-tabular mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
              Stream NFT {formatShortHash(stream.datum.streamId, 12, 8)} will be burned (-1)
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-md border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] p-3.5">
              <div className="text-[11.5px] font-medium text-[var(--accent-emerald)]">
                Accrued payout to beneficiary
              </div>
              <div className="font-mono-tabular mt-1 text-[18px] font-semibold text-[var(--ink-primary)]">
                {formatLovelaceAsAda(split.owedLovelace)} ADA
              </div>
              <div className="mt-1 text-[11px] text-[var(--ink-secondary)]">
                {split.beforeCliff
                  ? "Pre-cliff cancellation: 0 ADA accrued"
                  : "Tagged with CancelPayoutReceipt datum"}
              </div>
            </div>

            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <div className="text-[11.5px] font-medium text-[var(--ink-secondary)]">
                Unearned refund to employer
              </div>
              <div className="font-mono-tabular mt-1 text-[18px] font-semibold text-[var(--ink-primary)]">
                {formatLovelaceAsAda(split.employerRefund)} ADA
              </div>
              <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
                Returned in the same atomic transaction
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-[12px] text-[var(--ink-secondary)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-emerald)]" />
            <span>
              <strong>Anti-backdating invariant:</strong> The{" "}
              <code className="font-mono-tabular">stream_vault</code> validator
              evaluates accrued wages at the transaction&apos;s finite{" "}
              <code className="font-mono-tabular">upper_bound</code> (
              {new Date(split.cancelUpperBound).toLocaleTimeString()}), making it
              impossible to backdate cancellation and underpay earned wages.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[var(--border-hairline)] px-4 py-2 text-[12.5px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Keep streaming
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirm}
              className="rounded-md bg-[var(--accent-crimson)] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {submitting ? "Cancelling..." : "Cancel & settle accrued split"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
