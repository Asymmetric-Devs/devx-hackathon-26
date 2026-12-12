import { ADA, explorerTxUrl, formatAda } from "../demo-plan.js";
import type { RejectionReason } from "../reasons.js";
import { VaultPreCheckError } from "../vault.js";
import { Mutex, PaymentCap } from "./limits.js";
import { validateAmountAda, validateRecipient } from "./validate.js";

// The two tools the chat agent can call. They hold no chain code themselves:
// `VaultOps` is the seam (real implementation in ./ops.ts, a fake in tests).

export type StatusSummary = {
  budgetAda: number;
  usedAda: number;
  remainingAda: number;
  balanceAda: number;
  periodEndsAt: string;
  feeCapAda: number;
  accruedFeeAda: number;
  allowedRecipients: { label: string; address: string }[];
};

export type Action =
  | { kind: "payment"; status: "accepted"; recipient: string; lovelace: number; txHash: string; explorerUrl?: string }
  | { kind: "payment"; status: "blocked"; recipient: string; lovelace: number; rule: string; reason: string }
  | ({ kind: "status" } & StatusSummary);

export type VaultOps = {
  networkId: 0 | 1;
  /** "preprod" | "preview" | "mainnet" for explorer links; undefined on a devnet. */
  explorerNetwork?: string;
  status(): Promise<StatusSummary>;
  /** Build (script evaluation happens here), sign, submit and wait. */
  pay(recipient: string, lovelace: number, stage: { submitted: () => void }): Promise<{ txHash: string }>;
  explain(error: unknown): RejectionReason;
};

/** The agent key holds too little ADA to pay fees and collateral. */
export class AgentFloatError extends Error {
  constructor(public lovelace: number) {
    super("agent float too small");
  }
}

export type ChatTool = {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, { type: "string" | "number"; description: string }>; required: string[] };
  run(input: unknown): Promise<string>;
};

export type ToolDeps = {
  ops: VaultOps;
  mutex: Mutex;
  cap: PaymentCap;
  /** Collects the cards shown in the UI for this chat turn. */
  actions: Action[];
};

export function createTools({ ops, mutex, cap, actions }: ToolDeps): ChatTool[] {
  const pay: ChatTool = {
    name: "pay",
    description:
      "Pay an amount of ADA from the company card (the vault) to a Cardano address. " +
      "The chain enforces the rules; if it refuses, the result says no money moved.",
    inputSchema: {
      type: "object",
      properties: {
        recipient: { type: "string", description: "Bech32 Cardano address (addr_test1... on preprod)" },
        amount_ada: { type: "number", description: "Amount in ADA, e.g. 2 or 0.5" },
      },
      required: ["recipient", "amount_ada"],
    },
    async run(input) {
      const args = (input ?? {}) as { recipient?: unknown; amount_ada?: unknown };
      const recipient = validateRecipient(args.recipient, ops.networkId);
      if (!recipient.ok) return `Invalid request: ${recipient.error}. No payment was attempted; no money moved.`;
      const amount = validateAmountAda(args.amount_ada);
      if (!amount.ok) return `Invalid request: ${amount.error}. No payment was attempted; no money moved.`;
      const to = recipient.value;
      const lovelace = amount.value;

      return mutex.run(async () => {
        if (!cap.hasRoom()) {
          return "The demo's hourly payment limit is reached, so this was not attempted. No money moved. Try again later.";
        }
        let submitted = false;
        try {
          const { txHash } = await ops.pay(to, lovelace, { submitted: () => (submitted = true) });
          cap.record();
          const explorerUrl = ops.explorerNetwork ? explorerTxUrl(ops.explorerNetwork, txHash) : undefined;
          actions.push({ kind: "payment", status: "accepted", recipient: to, lovelace, txHash, explorerUrl });
          return `ACCEPTED on-chain: ${formatAda(lovelace)} sent to ${to}. Money moved. Transaction ${explorerUrl ?? txHash}`;
        } catch (error) {
          if (error instanceof AgentFloatError) {
            return "The agent has too little ADA for network fees and collateral (its float is used up), so this was not attempted. No money moved. The owner would need to send the agent a few ADA.";
          }
          if (submitted) {
            return "The transaction was submitted but its confirmation could not be read. Money may have moved; check the vault status.";
          }
          if (!(error instanceof VaultPreCheckError) && !isScriptFailure(error, ops)) {
            return "The payment could not be built because of a technical problem (not a vault rule). No money moved.";
          }
          const { rule, reason } = ops.explain(error);
          actions.push({ kind: "payment", status: "blocked", recipient: to, lovelace, rule, reason });
          return `BLOCKED by the vault's on-chain rules (${rule}): ${reason}. Nothing was sent; no money moved.`;
        }
      });
    },
  };

  const status: ChatTool = {
    name: "vault_status",
    description:
      "Read the vault: period budget used and remaining, balance, allowed recipients (the first is the supplier), fee cap and accrued protocol fee.",
    inputSchema: { type: "object", properties: {}, required: [] },
    async run() {
      const s = await ops.status();
      actions.push({ kind: "status", ...s });
      const recipients = s.allowedRecipients.map((r) => `${r.label}: ${r.address}`).join("; ");
      return (
        `Budget ${s.budgetAda} ADA per period; used ${s.usedAda} ADA, remaining ${s.remainingAda} ADA (period ends ${s.periodEndsAt}). ` +
        `Vault balance ${s.balanceAda} ADA. Network fee cap ${s.feeCapAda} ADA. Accrued protocol fee ${s.accruedFeeAda} ADA. ` +
        `Allowed recipients: ${recipients}.`
      );
    },
  };

  return [pay, status];
}

// A failed build is a rule rejection when the error carries a script
// evaluation failure; anything else (network, indexer) is a technical error.
function isScriptFailure(error: unknown, ops: VaultOps): boolean {
  return ops.explain(error).rule !== "unknown" || /script|evaluat|Reward\[|Spend\[/i.test(String((error as Error)?.message ?? error));
}

export const adaOf = (lovelace: bigint | number): number => Math.round((Number(lovelace) / ADA) * 1e6) / 1e6;
