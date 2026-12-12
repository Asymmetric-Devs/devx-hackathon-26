import { useEffect, useState } from "react";
import {
  type ActiveStream,
  computeStreamSnapshot,
  formatLovelaceAsAda,
} from "devx-hackathon-26-off-chain";

type SingleCounterProps = {
  stream: ActiveStream;
  field?: "claimable" | "vested" | "unvested";
  className?: string;
  showUnit?: boolean;
};

/**
 * Isolated leaf ticker updating at 120ms using exact BigInt vesting math from
 * `off-chain`. Isolating the interval here prevents parent tables and charts
 * from re-rendering on every tick.
 */
export function LiveStreamCounter({
  stream,
  field = "claimable",
  className = "",
  showUnit = true,
}: SingleCounterProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isRunning = nowMs < stream.datum.endTime;

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 120);
    return () => window.clearInterval(id);
  }, [isRunning]);

  const snap = computeStreamSnapshot(
    stream.datum,
    stream.utxo.output.amount,
    nowMs,
  );
  const value =
    field === "vested"
      ? snap.vestedLovelace
      : field === "unvested"
        ? snap.unvestedLovelace
        : snap.claimableLovelace;

  return (
    <span className={`font-mono-tabular ${className}`}>
      {formatLovelaceAsAda(value)}
      {showUnit ? (
        <span className="ml-1.5 text-[0.72em] font-medium text-[var(--ink-muted)]">
          ADA
        </span>
      ) : null}
    </span>
  );
}

type AggregateCounterProps = {
  streams: ActiveStream[];
  className?: string;
  onDark?: boolean;
};

export function LiveAggregateClaimable({
  streams,
  className = "",
  onDark = false,
}: AggregateCounterProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasActive = streams.some((s) => nowMs < s.datum.endTime);

  useEffect(() => {
    if (!hasActive) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [hasActive]);

  let totalClaimable = 0n;
  for (const s of streams) {
    const snap = computeStreamSnapshot(s.datum, s.utxo.output.amount, nowMs);
    totalClaimable += snap.claimableLovelace;
  }

  const formatted = formatLovelaceAsAda(totalClaimable);
  const [whole, frac] = formatted.split(".");

  return (
    <span className={`font-mono-tabular ${className}`}>
      <span>{Number(whole).toLocaleString("en-US")}</span>
      <span className="text-[var(--accent-chrono)]">.{frac}</span>
      <span
        className={`ml-2 text-[0.42em] font-semibold tracking-normal ${
          onDark ? "text-[var(--ink-on-dark-muted)]" : "text-[var(--ink-muted)]"
        }`}
      >
        ADA
      </span>
    </span>
  );
}
