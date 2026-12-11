import { explainRejection } from "../reasons.js";
import { type ChainProvider, waitForTx } from "../node.js";
import {
  buildAgentPay,
  deriveVault,
  readVaultState,
  type VaultDeployment,
  type VaultTxInput,
  waitForVaultUtxo,
} from "../vault.js";
import { adaOf, type VaultOps } from "./tools.js";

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
