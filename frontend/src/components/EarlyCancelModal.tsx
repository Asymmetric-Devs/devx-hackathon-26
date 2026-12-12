import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck, X } from "lucide-react";
import {
  computeCancelOwedBundle,
  formatLovelaceAsAda,
} from "devx-hackathon-26-off-chain";

import { useI18n } from "../i18n";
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
  const { t, locale } = useI18n();
  const [submitting, setSubmitting] = useState(false);

  const split = useMemo(() => {
    if (!stream) return null;
    const cancelUpperBound = Math.min(
      Date.now() + 120_000,
      stream.datum.endTime - 2000,
    );
    const currentLovelace = BigInt(
      stream.utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ??
        "0",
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="early-cancel-title"
        className="instrument-shell w-full max-w-lg text-[var(--ink-primary)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[var(--accent-crimson)]" />
            <h2
              id="early-cancel-title"
              className="font-display text-[16px] font-bold text-[var(--ink-primary)]"
            >
              {t.cancelModal.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-[13px]">
          <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
            <div className="font-display font-bold text-[var(--ink-primary)]">
              {stream.label}
            </div>
            <div className="font-mono-tabular mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
              {t.cancelModal.burnPrefix}{" "}
              {formatShortHash(stream.datum.streamId, 12, 8)}{" "}
              {t.cancelModal.burnSuffix}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-sm border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] p-3.5">
              <div className="text-[11.5px] font-semibold text-[var(--accent-emerald)]">
                {t.cancelModal.accruedTitle}
              </div>
              <div className="font-mono-tabular mt-1 text-[18px] font-semibold text-[var(--ink-primary)]">
                {formatLovelaceAsAda(split.owedLovelace)} ADA
              </div>
              <div className="mt-1 text-[11px] text-[var(--ink-secondary)]">
                {split.beforeCliff
                  ? t.cancelModal.preCliffNote
                  : t.cancelModal.receiptNote}
              </div>
            </div>

            <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <div className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                {t.cancelModal.refundTitle}
              </div>
              <div className="font-mono-tabular mt-1 text-[18px] font-semibold text-[var(--ink-primary)]">
                {formatLovelaceAsAda(split.employerRefund)} ADA
              </div>
              <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
                {t.cancelModal.atomicNote}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[12px] text-[var(--ink-secondary)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-emerald)]" />
            <span>
              <strong>{t.cancelModal.invariantTitle}</strong>{" "}
              {t.cancelModal.invariantBody1}{" "}
              <code className="font-mono-tabular">stream_vault</code>{" "}
              {t.cancelModal.invariantBody2}{" "}
              <code className="font-mono-tabular">upper_bound</code> (
              {new Date(split.cancelUpperBound).toLocaleTimeString(
                locale === "es" ? "es-AR" : "en-US",
              )}
              ){t.cancelModal.invariantBody3}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[7px] border border-[var(--border-hairline)] px-4 py-2 font-mono-tabular text-[11.5px] font-semibold text-[var(--ink-secondary)] uppercase transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              {t.cancelModal.keepStreaming}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirm}
              className="rounded-[7px] border border-[var(--accent-chrono)] bg-[var(--accent-chrono)] px-4 py-2 font-mono-tabular text-[11.5px] font-semibold text-white uppercase shadow-xs transition-all hover:bg-[var(--accent-chrono-hover)] active:translate-y-[0.5px] disabled:opacity-50"
            >
              {submitting ? t.cancelModal.cancelling : t.cancelModal.confirmBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
