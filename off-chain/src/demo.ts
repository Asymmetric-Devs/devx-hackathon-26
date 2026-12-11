import type { BuiltTx } from "@meshsdk/core";

import { ADA, type DemoOptions, explorerTxUrl, formatAda, planDemo, randomPurchase } from "./demo-plan.js";
import { explainRejection } from "./reasons.js";
import { type ChainProvider, waitForTx } from "./node.js";
import {
  buildAgentPay,
  deriveVault,
  readVaultState,
  type VaultDeployment,
  VaultPreCheckError,
  type VaultTxInput,
  waitForVaultUtxo,
} from "./vault.js";

// The demo agent: a small autonomous loop that buys from the vault's first
// allowed recipient, then (once) plays a compromised agent. It only ever uses
// the agent's wallet; the owner key is never touched.

export type DemoDeps = {
  /** The agent's context: its wallet, the shared provider and the network. */
  input: VaultTxInput;
  provider: ChainProvider;
  deployment: VaultDeployment;
  /** "preprod" | "preview" | "mainnet" for Cardanoscan links; undefined on a devnet. */
  explorerNetwork?: string;
  /** A fresh address nobody owns, for the attack. */
  attackerAddress: string;
  log?: (line: string) => void;
  color?: boolean;
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type DemoSummary = {
  payments: number;
  paidLovelace: number;
  blocked: number;
  /** The rule behind each blocked attempt, in order. */
  blockedRules: string[];
  txHashes: string[];
};

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function runDemo(options: DemoOptions, deps: DemoDeps): Promise<DemoSummary> {
  const log = deps.log ?? ((line: string) => console.log(line));
  const sleep = deps.sleep ?? defaultSleep;
  const paint = (code: string, text: string) => (deps.color === false ? text : `\x1b[${code}m${text}\x1b[0m`);
  const dim = (t: string) => paint("2", t);
  const green = (t: string) => paint("32;1", t);
  const red = (t: string) => paint("31;1", t);
  const bold = (t: string) => paint("1", t);
  const stamp = () => dim(new Date().toLocaleTimeString("en-GB"));

  const { deployment, provider, input } = deps;
  const vault = deriveVault(deployment);
  const supplier = vault.allowedAddresses[0];
  if (!supplier) throw new Error("The vault has no allowed recipient to buy from");
  const budget = deployment.policy.budgetLovelace;

  const summary: DemoSummary = { payments: 0, paidLovelace: 0, blocked: 0, blockedRules: [], txHashes: [] };

  const attempt = async (recipient: string, lovelace: number): Promise<BuiltTx> => {
    const { built } = await buildAgentPay(input, deployment, recipient, lovelace);
    return built;
  };

  log(bold("AgentVault demo agent") + dim(`  vault ${vault.wallet.address.slice(0, 24)}…  supplier ${supplier.slice(0, 20)}…`));
  const plan = planDemo(options);
  for (const [i, step] of plan.entries()) {
    if (i > 0) await sleep(options.intervalMs);
    const n = `[${i + 1}/${plan.length}]`;

    if (step === "buy") {
      const lovelace = randomPurchase(deps.random);
      log(`${stamp()} ${n} agent buys supplies for ${formatAda(lovelace)}…`);
      const built = await attempt(supplier, lovelace);
      await built.sign();
      await built.submit();
      await waitForTx(provider, built.txHash, vault.wallet.address);
      await waitForVaultUtxo(provider, deployment, built.txHash);
      summary.payments += 1;
      summary.paidLovelace += lovelace;
      summary.txHashes.push(built.txHash);
      const link = deps.explorerNetwork ? explorerTxUrl(deps.explorerNetwork, built.txHash) : undefined;
      log(`${stamp()}     ${green("ACCEPTED")} ${formatAda(lovelace)}  tx ${link ?? built.txHash}`);
      const s = await readVaultState(provider, deployment);
      log(
        dim(
          `            budget used ${formatAda(s.periodSpent)} / ${formatAda(budget)}, ` +
            `remaining ${formatAda(s.periodRemaining)}; accrued fee ${formatAda(s.accrued)}`,
        ),
      );
      continue;
    }

    const attack = step === "attack";
    const target = attack ? deps.attackerAddress : supplier;
    // A big transfer to a stranger; or to the supplier but beyond the whole budget.
    // The attack stays inside the remaining budget, so only the allow list is at fault.
    const remaining = Number((await readVaultState(provider, deployment)).periodRemaining);
    const lovelace = attack ? Math.max(Math.min(Math.floor(remaining / 2), 25 * ADA), 2 * ADA) : budget + 10 * ADA;
    log(
      `${stamp()} ${n} ${red(attack ? "COMPROMISED AGENT" : "OVERSPENDING AGENT")} tries to send ` +
        `${formatAda(lovelace)} to ${attack ? `attacker ${target.slice(0, 20)}…` : "the supplier"}`,
    );
    try {
      const built = await attempt(target, lovelace);
      // The chain should have refused it already; never submit a surprise success.
      log(red(`    UNEXPECTED: the vault would have accepted it (tx ${built.txHash}); not submitted`));
    } catch (error) {
      if (error instanceof VaultPreCheckError) throw error;
      const { rule, reason } = explainRejection(error, vault);
      summary.blocked += 1;
      summary.blockedRules.push(rule);
      log(`${stamp()}     ${red("BLOCKED BY CARDANO:")} ${reason}`);
    }
  }

  log(
    bold(`Done: paid ${formatAda(summary.paidLovelace)} in ${summary.payments} payments, `) +
      bold(`blocked ${summary.blocked} attack${summary.blocked === 1 ? "" : "s"}.`),
  );
  return summary;
}
