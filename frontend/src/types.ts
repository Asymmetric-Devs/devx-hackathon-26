import type { ActiveStream, StreamProtocolParams } from "devx-hackathon-26-off-chain";

export type ActiveTab = "streams" | "payroll" | "analytics";

export type AppMode = "sandbox" | "live";

export type ProviderType = "proxy" | "demeter" | "blockfrost" | "koios" | "yaci";

export type CardanoNetworkName = "preprod" | "preview" | "mainnet" | "devnet";

export type ProviderSettingsConfig = {
  network: CardanoNetworkName;
  providerType: ProviderType;
  providerKey: string;
  proxyUrl: string;
  indexerUrl: string;
  settingsPolicyId: string;
  settingsTokenName: string;
  settingsAddress: string;
  streamVaultRefUtxo: string;
};

export type LabeledStream = ActiveStream & {
  label: string;
  department: string;
  beneficiaryDisplay: string;
  employerDisplay: string;
  role: "incoming" | "outgoing" | "both";
};

export type ReceiptRecord = {
  id: string;
  kind: "open_fee" | "claim" | "cancel_payout" | "treasury_deposit" | "guard_blocked";
  timestampMs: number;
  amountAda: string;
  counterparty: string;
  txHash: string;
  note: string;
  noteEs?: string;
};

export type SandboxTreasurySnapshot = {
  address: string;
  lovelaceBalance: bigint;
  periodSpentLovelace: bigint;
  maxSpendPerPeriod: bigint;
  periodIntervalDays: number;
  multisigThreshold: number;
  multisigMembers: number;
  payrollGuardHash: string;
  periodLimitHash: string;
};

export type ProtocolOverview = {
  params: StreamProtocolParams;
  streamVaultHash: string;
  payrollGuardHash: string;
};
