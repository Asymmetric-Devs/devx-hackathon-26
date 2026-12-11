import type { VaultPolicy } from "@agentvault/off-chain";
import type { Policy } from "./types";

export const DAY_MS = 24 * 3600 * 1000;
export const DEFAULT_FEE_BPS = 50;
export const DEFAULT_MAX_ACCRUED_LOVELACE = 3_000_000;
export const DEFAULT_APPLY_DELAY_MS = 60_000;
/** Amount of the demo "valid payment" (ADA). */
export const DEMO_PAYMENT_LOVELACE = 2_000_000;

export const explorerTx = (hash: string) => `https://preprod.cardanoscan.io/transaction/${hash}`;

export const ada = (lovelace: bigint | number): string => {
  const v = BigInt(lovelace);
  const whole = v / 1_000_000n;
  const frac = (v % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
};

/** Lovelace as ADA rounded to 2 decimals for summaries ("11.59", "50"). */
export const adaShort = (lovelace: bigint | number): string =>
  (Number(lovelace) / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** UI policy (lovelace bigints, "day"/"week") to the off-chain `VaultPolicy`. */
export function toVaultPolicy(p: Policy): VaultPolicy {
  return {
    budgetLovelace: Number(p.budgetLovelace),
    intervalMs: p.period === "week" ? 7 * DAY_MS : DAY_MS,
    allowedRecipients: [...p.recipients],
    maxNetworkFee: Number(p.maxNetworkFeeLovelace),
    feeBps: DEFAULT_FEE_BPS,
    maxAccrued: DEFAULT_MAX_ACCRUED_LOVELACE,
  };
}

export interface Bar {
  /** 0..100, clamped. */
  pct: number;
  used: bigint;
  remaining: bigint;
  over: boolean;
}

/** Math for the "used vs remaining" bars (budget and accrued fee). */
export function barMath(used: bigint, total: bigint): Bar {
  if (total <= 0n) return { pct: 0, used, remaining: 0n, over: used > 0n };
  const pct = Math.min(100, Math.max(0, Number((used * 10_000n) / total) / 100));
  return { pct, used, remaining: total > used ? total - used : 0n, over: used > total };
}

/** Seconds until `target` (POSIX ms), never negative. */
export const secondsUntil = (target: number, now: number): number => Math.max(0, Math.ceil((target - now) / 1000));

export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export type AttackKind = "recipient" | "budget";

/**
 * Turn a Mesh script-evaluation failure (or any error) into a short reason a
 * human can read. `attack` is the kind of malicious payment that was tried, used
 * to name the violated rule when the evaluator's trace carries no rule name.
 */
export function explainRejection(err: unknown, attack?: AttackKind): string {
  const raw = err instanceof Error ? err.message : String(err);
  const text = raw.toLowerCase();
  const evaluation =
    /evaluat|redeemer|script|validator|plutus|budget exceeded|phase-?2/.test(text) ||
    (err instanceof Error && /evaluation/i.test(err.name));
  if (/allow|recipient/.test(text))
    return "Rejected on-chain: recipient is not on the vault's allow list.";
  if (/spending.?limit|period.?limit|over.?budget|limit exceeded|exceeds? the (period|limit|budget)/.test(text))
    return "Rejected on-chain: payment exceeds the period spending limit.";
  if (/network.?fee|fee.?cap/.test(text)) return "Rejected on-chain: network fee is above the fee cap.";
  if (/protocol.?fee|accrued|settle/.test(text))
    return "Rejected on-chain: the protocol fee is not accrued or settled correctly.";
  if (evaluation && attack === "recipient")
    return "Rejected on-chain: recipient is not on the vault's allow list (script evaluation failed).";
  if (evaluation && attack === "budget")
    return "Rejected on-chain: payment exceeds the period spending limit (script evaluation failed).";
  if (evaluation) return `Rejected on-chain: script evaluation failed. ${shorten(raw)}`;
  return shorten(raw);
}

const shorten = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n)}...` : s);
