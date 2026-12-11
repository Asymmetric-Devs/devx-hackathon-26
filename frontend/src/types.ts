import type { VaultDeployment } from "@agentvault/off-chain";

export type Period = "day" | "week";

export interface PolicyForm {
  budgetAda: string;
  period: Period;
  recipients: string[];
  maxNetworkFeeAda: string;
  initialDepositAda: string;
}

export interface Policy {
  budgetLovelace: bigint;
  period: Period;
  recipients: string[];
  maxNetworkFeeLovelace: bigint;
  initialDepositLovelace: bigint;
}

/** A vault this browser knows about: the off-chain deployment plus UI bookkeeping. */
export interface StoredVault {
  id: string;
  createdAt: string;
  network: "preprod";
  vaultAddress: string;
  /** Policy id of the vault NFT. */
  policyId: string;
  ownerAddress: string;
  deployment: VaultDeployment;
  /** Tx hashes of the creation steps, in order. */
  createTxs: string[];
}
