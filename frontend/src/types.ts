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

/** Placeholder: replaced by the off-chain `VaultDeployment` type in ticket 04. */
export interface VaultDeployment {
  id: string;
  createdAt: string;
  network: "preprod";
  vaultAddress: string;
  policyId: string;
  ownerAddress: string;
  agentAddress: string;
  policy: { budgetLovelace: string; period: Period; recipients: string[]; maxNetworkFeeLovelace: string };
}
