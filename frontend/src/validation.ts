import type { Policy, PolicyForm } from "./types";

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
  }
  return chk >>> 0;
}

/** True for a valid bech32 `addr_test1...` string (checksum verified). */
export function isTestnetAddress(addr: string): boolean {
  if (addr !== addr.toLowerCase() || addr.length > 150) return false;
  const pos = addr.lastIndexOf("1");
  if (pos < 1 || addr.slice(0, pos) !== "addr_test") return false;
  const data: number[] = [];
  for (const c of addr.slice(pos + 1)) {
    const i = CHARSET.indexOf(c);
    if (i < 0) return false;
    data.push(i);
  }
  if (data.length < 7) return false;
  const hrp = addr.slice(0, pos);
  const exp = [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];
  return polymod([...exp, ...data]) === 1;
}

/** Parse a decimal ADA string (max 6 decimals, > 0) to lovelace. */
export function adaToLovelace(s: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(s.trim());
  if (!m) return null;
  const v = BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0") || "0");
  return v > 0n ? v : null;
}

export type ValidationResult =
  | { ok: true; policy: Policy }
  | { ok: false; errors: Partial<Record<keyof PolicyForm, string>> };

export function validatePolicyForm(f: PolicyForm): ValidationResult {
  const errors: Partial<Record<keyof PolicyForm, string>> = {};
  const budget = adaToLovelace(f.budgetAda);
  const fee = adaToLovelace(f.maxNetworkFeeAda);
  const deposit = adaToLovelace(f.initialDepositAda);
  if (budget === null) errors.budgetAda = "Enter an ADA amount greater than 0 (max 6 decimals)";
  if (fee === null) errors.maxNetworkFeeAda = "Enter an ADA amount greater than 0 (max 6 decimals)";
  if (deposit === null) errors.initialDepositAda = "Enter an ADA amount greater than 0 (max 6 decimals)";
  if (f.period !== "day" && f.period !== "week") errors.period = "Choose day or week";
  if (f.recipients.length === 0) errors.recipients = "Add at least one allowed recipient";
  else if (f.recipients.some((r) => !isTestnetAddress(r)))
    errors.recipients = "Every recipient must be a valid bech32 testnet address (addr_test1...)";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    policy: {
      budgetLovelace: budget!,
      period: f.period,
      recipients: [...f.recipients],
      maxNetworkFeeLovelace: fee!,
      initialDepositLovelace: deposit!,
    },
  };
}
