import { MeshTxBuilder, MeshWallet } from "@meshsdk/core";

import { explainRejection } from "../reasons.js";
import { type ChainProvider, waitForTx } from "../node.js";
import {
  buildAgentPay,
  deriveVault,
  findWalletUtxo,
  keyHashOf,
  readVaultState,
  type VaultDeployment,
  type VaultTxInput,
  waitForVaultUtxo,
} from "../vault.js";
import { adaOf, AgentFloatError, type VaultOps } from "./tools.js";

/** Below this the agent cannot cover a payment's fee and collateral. */
export const MIN_AGENT_FLOAT_LOVELACE = 2_000_000;

const lovelaceIn = (utxos: { output: { amount: { unit: string; quantity: string }[] } }[]) =>
  utxos.reduce((n, u) => n + Number(u.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? 0), 0);

/** The real vault operations, signing as the agent only. */
export function createVaultOps(args: {
  input: VaultTxInput;
  provider: ChainProvider;
  deployment: VaultDeployment;
  explorerNetwork?: string;
}): VaultOps {
  const { input, provider, deployment } = args;
  const vault = deriveVault(deployment);
  return {
    networkId: deployment.networkId,
    explorerNetwork: args.explorerNetwork,
    async status() {
      const s = await readVaultState(provider, deployment);
      const treasury = deployment.treasuryAddress;
      return {
        budgetAda: adaOf(deployment.policy.budgetLovelace),
        usedAda: adaOf(s.periodSpent),
        remainingAda: adaOf(s.periodRemaining),
        balanceAda: adaOf(s.balance),
        periodEndsAt: new Date(s.periodEnd).toISOString(),
        feeCapAda: adaOf(deployment.policy.maxNetworkFee),
        accruedFeeAda: adaOf(s.accrued),
        allowedRecipients: vault.allowedAddresses
          .filter((a) => a !== treasury)
          .map((address, i) => ({ label: i === 0 ? "supplier" : "recipient", address })),
      };
    },
    async pay(recipient, lovelace, stage) {
      const float = lovelaceIn(await provider.fetchAddressUTxOs(deployment.agentAddress));
      if (float < MIN_AGENT_FLOAT_LOVELACE) throw new AgentFloatError(float);
      const { built } = await buildAgentPay(input, deployment, recipient, lovelace);
      await built.sign();
      await built.submit();
      stage.submitted();
      await waitForTx(provider, built.txHash, vault.wallet.address);
      await waitForVaultUtxo(provider, deployment, built.txHash);
      return { txHash: built.txHash };
    },
    explain: (error) => explainRejection(error, vault),
  };
}

export type SweepResult = { status: "swept"; txHash: string } | { status: "nothing" } | { status: "vault_open" } | { status: "wrong_owner" };

/**
 * After the visitor closed the vault, send what is left of the agent's float
 * to the visitor's own address. Refuses while the vault still exists, and
 * only ever pays the owner recorded in the deployment.
 */
export async function sweepFloat(args: {
  provider: ChainProvider;
  networkId: 0 | 1;
  mnemonic: string[];
  deployment: VaultDeployment;
  ownerAddress: string;
}): Promise<SweepResult> {
  const { provider, deployment } = args;
  let ownerHash: string;
  try {
    ownerHash = keyHashOf(args.ownerAddress);
  } catch {
    return { status: "wrong_owner" };
  }
  if (ownerHash !== deployment.ownerKeyHash) return { status: "wrong_owner" };
  if (await findWalletUtxo(provider, deriveVault(deployment))) return { status: "vault_open" };
  const agent = new MeshWallet({ networkId: args.networkId, fetcher: provider, submitter: provider, key: { type: "mnemonic", words: args.mnemonic } });
  await agent.init();
  const utxos = await agent.getUtxos();
  if (utxos.length === 0) return { status: "nothing" };
  const unsigned = await new MeshTxBuilder({ fetcher: provider, submitter: provider })
    .changeAddress(args.ownerAddress)
    .selectUtxosFrom(utxos)
    .complete();
  const txHash = await provider.submitTx(await agent.signTx(unsigned));
  await waitForTx(provider, txHash, args.ownerAddress);
  return { status: "swept", txHash };
}
