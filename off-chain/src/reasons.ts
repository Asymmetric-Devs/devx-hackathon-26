import type { DerivedVault } from "./vault.js";

// Turns a failed agent payment (a script-evaluation error from the builder)
// into a plain-language reason. Pure and framework-agnostic, so a frontend can
// reuse it. The ledger numbers the withdrawals in ascending order of their
// reward-account (script) hash, so `Reward[n]` is the n-th smallest spender
// hash; `Spend[0]` is the vault's own wallet script (the signer check).

export type SpenderName = keyof DerivedVault["spenderHashes"];

export type RejectionReason = {
  /** The rule that failed, or "unknown" when the error is not a script failure. */
  rule: SpenderName | "signer" | "unknown";
  /** One plain sentence for a human. */
  reason: string;
};

const SPENDER_REASONS: Record<SpenderName, string> = {
  allowList: "recipient is not on the vault's allow list",
  periodLimit: "payment would exceed the period budget",
  feeCap: "network fee is above the vault's fee cap",
  protocolFee: "protocol fee was not accrued or settled as required",
};

/** The spender behind `Reward[index]`: spenders sorted by script hash. */
export function spenderAtRewardIndex(
  index: number,
  spenderHashes: DerivedVault["spenderHashes"],
): SpenderName | undefined {
  const sorted = (Object.entries(spenderHashes) as [SpenderName, string][]).sort(([, a], [, b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  return sorted[index]?.[0];
}

const messageOf = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error);
  const details = (error as { details?: unknown }).details;
  let extra = "";
  if (details !== undefined) {
    try {
      extra = JSON.stringify(details, (_, v) => (typeof v === "bigint" ? v.toString() : v));
    } catch {
      extra = "";
    }
  }
  return `${error.message} ${extra}`;
};

/**
 * Explain why the chain refused a payment. `vault` only needs the spender
 * hashes (a `DerivedVault` from `deriveVault`).
 */
export function explainRejection(
  error: unknown,
  vault: Pick<DerivedVault, "spenderHashes">,
): RejectionReason {
  const message = messageOf(error);
  const reward = /Reward\[(\d+)\]/.exec(message);
  if (reward) {
    const rule = spenderAtRewardIndex(Number(reward[1]), vault.spenderHashes);
    if (rule) return { rule, reason: SPENDER_REASONS[rule] };
  }
  if (/Spend\[\d+\]/.test(message)) {
    return { rule: "signer", reason: "the agent is not an authorized signer of this vault" };
  }
  if (/script evaluation failed|evaluateTx|ScriptFailures|PlutusFailure/i.test(message)) {
    return { rule: "unknown", reason: "a vault rule rejected the transaction" };
  }
  return { rule: "unknown", reason: message.trim().slice(0, 160) };
}
