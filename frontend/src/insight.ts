import type { VaultPolicy } from "@agentvault/off-chain";
import { ada } from "./logic";

export type SpenderKey = "periodLimit" | "allowList" | "feeCap" | "protocolFee";

/** Plain-language reason each spender script blocks a payment. */
export const SPENDER_REASONS: Record<SpenderKey, string> = {
  allowList: "recipient not on the allow list",
  periodLimit: "over this period's budget",
  feeCap: "network fee above the cap",
  protocolFee: "protocol fee not settled",
};

/**
 * Which spender script failed. Withdrawal redeemers are indexed in ascending
 * script-hash order, so `Reward[n]` is the n-th smallest spender hash. Reads the
 * evaluator's structured failures first, then the message text.
 */
export function blockedSpender(err: unknown, hashes: Record<SpenderKey, string>): SpenderKey | null {
  const sorted = (Object.entries(hashes) as [SpenderKey, string][]).sort((a, b) => a[1].localeCompare(b[1]));
  const byIndex = (i: number) => sorted[i]?.[0] ?? null;

  const failures = (err as { failures?: { tag?: string; index?: number }[] } | null)?.failures;
  if (Array.isArray(failures)) {
    for (const f of failures) {
      if (/reward|withdraw/i.test(String(f.tag)) && typeof f.index === "number") {
        const k = byIndex(f.index);
        if (k) return k;
      }
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  const m = /(?:reward|withdraw\w*)\W{0,3}(\d+)/i.exec(msg);
  if (m) {
    const k = byIndex(Number(m[1]));
    if (k) return k;
  }
  for (const [k, h] of sorted) if (msg.toLowerCase().includes(h.toLowerCase())) return k;
  return null;
}

/** "5h 12m", "12m", "under 1m", "2d 2h" until `target`; "now" when passed. */
export function timeUntilReset(target: number, now: number): string {
  const mins = Math.floor((target - now) / 60_000);
  if (target <= now) return "now";
  if (mins < 1) return "under 1m";
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export const shortAddress = (a: string): string => (a.length > 24 ? `${a.slice(0, 11)}...${a.slice(-6)}` : a);

export const labelAddress = (a: string, labels: Record<string, string>): string => labels[a] ?? shortAddress(a);

export function policyChips(p: VaultPolicy): string[] {
  const n = p.allowedRecipients.length;
  const days = p.intervalMs / 86_400_000;
  const period = days === 1 ? "day" : days === 7 ? "week" : `${days} days`;
  return [
    `Max ${ada(p.budgetLovelace)} ADA per ${period}`,
    `Only pays ${n} approved address${n === 1 ? "" : "es"}`,
    `Network fee up to ${ada(p.maxNetworkFee)} ADA`,
    `${p.feeBps / 100}% protocol fee`,
  ];
}

type OutLike = { address: string; amount: { unit: string; quantity: string }[] };
export interface TxLike {
  validContract?: boolean;
  /** Providers return either bare outputs or UTxOs wrapping them. */
  outputs: (OutLike | { output: OutLike })[];
}
export interface TxContext {
  vault: string;
  labels: Record<string, string>;
  recipients: string[];
  treasury: string;
}
export interface TxSummary {
  kind: "payment" | "vault" | "failed";
  title: string;
  lovelace: bigint;
  feeLovelace: bigint;
}

const outOf = (o: TxLike["outputs"][number]): OutLike => ("output" in o ? o.output : o);
const lovelaceOf = (o: OutLike) => BigInt(o.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0");

/** One-line description of a vault transaction from where its outputs went. */
export function describeTx(tx: TxLike, ctx: TxContext): TxSummary {
  if (tx.validContract === false) return { kind: "failed", title: "Script rejected", lovelace: 0n, feeLovelace: 0n };
  let paid = 0n;
  let fee = 0n;
  let to: string | null = null;
  for (const raw of tx.outputs) {
    const o = outOf(raw);
    if (o.address === ctx.treasury) fee += lovelaceOf(o);
    else if (ctx.recipients.includes(o.address)) {
      paid += lovelaceOf(o);
      to = o.address;
    }
  }
  if (to) {
    return { kind: "payment", title: `Paid ${ada(paid)} ADA to ${labelAddress(to, ctx.labels)}`, lovelace: paid, feeLovelace: fee };
  }
  if (fee > 0n) {
    return { kind: "payment", title: `Settled ${ada(fee)} ADA protocol fee`, lovelace: 0n, feeLovelace: fee };
  }
  return { kind: "vault", title: "Vault created or funded", lovelace: 0n, feeLovelace: 0n };
}
