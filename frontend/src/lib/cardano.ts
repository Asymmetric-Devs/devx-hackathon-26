import {
  BlockfrostProvider,
  BrowserWallet,
  KoiosProvider,
  YaciProvider,
  type UTxO,
} from "@meshsdk/core";
import {
  type ActiveStream,
  addressToCredential,
  type ChainClient,
  chainTime,
  decodeSettings,
  findSettingsUtxo,
  type OpenStreamSpec,
  type SettingsRef,
  type StreamProtocolParams,
  StreamVaultContract,
} from "devx-hackathon-26-off-chain";

import type {
  CardanoNetworkName,
  ProviderSettingsConfig,
  ProviderType,
} from "../types";

const STORAGE_KEY = "cardanostream.providerConfig.v1";

export type InstalledWalletInfo = {
  id: string;
  name: string;
  icon: string;
  version: string;
};

export type ConnectedWalletState = {
  id: string;
  name: string;
  icon: string;
  address: string;
  networkId: number;
  balanceLovelace: bigint;
  wallet: BrowserWallet;
};

export const PREPROD_SETTINGS_POLICY_ID =
  "41813ca235c302b310693b7d4412bc41b7492e2665c2c0f77b6236ad";
export const PREPROD_SETTINGS_TOKEN_NAME = "73657474696e6773";
export const PREPROD_SETTINGS_ADDRESS =
  "addr_test1wpqcz09zxhps9vcsdyah63qjh3qmwjfwyeju9s8h0d3rdtgsjc22d";
export const PREPROD_STREAM_VAULT_POLICY_ID =
  "d0653be35b435763cd3d8bb42430150349fc46c92c0dff1045d21b95";

export function loadProviderConfig(): ProviderSettingsConfig {
  const defaults: ProviderSettingsConfig = {
    network: (import.meta.env.VITE_CARDANO_NETWORK || "preprod") as CardanoNetworkName,
    providerType: (import.meta.env.VITE_PROVIDER_TYPE || "blockfrost") as ProviderType,
    providerKey: import.meta.env.VITE_PROVIDER_KEY || "",
    indexerUrl: import.meta.env.VITE_INDEXER_URL || "http://localhost:8080/api/v1/",
    settingsPolicyId:
      import.meta.env.VITE_SETTINGS_POLICY_ID || PREPROD_SETTINGS_POLICY_ID,
    settingsTokenName:
      import.meta.env.VITE_SETTINGS_TOKEN_NAME || PREPROD_SETTINGS_TOKEN_NAME,
    settingsAddress:
      import.meta.env.VITE_SETTINGS_ADDRESS || PREPROD_SETTINGS_ADDRESS,
    streamVaultRefUtxo: import.meta.env.VITE_STREAM_VAULT_REF_UTXO || "",
  };

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaults;
    const parsed = JSON.parse(saved) as Partial<ProviderSettingsConfig>;
    return {
      ...defaults,
      ...parsed,
      providerKey: parsed.providerKey || defaults.providerKey,
      settingsPolicyId: parsed.settingsPolicyId || defaults.settingsPolicyId,
      settingsTokenName:
        parsed.settingsTokenName || defaults.settingsTokenName,
      settingsAddress: parsed.settingsAddress || defaults.settingsAddress,
    };
  } catch {
    return defaults;
  }
}

export function saveProviderConfig(config: ProviderSettingsConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore private-mode storage errors.
  }
}

export function hasLiveProviderConfig(config: ProviderSettingsConfig): boolean {
  if (!config.settingsPolicyId || !config.settingsAddress) return false;
  if (config.providerType === "yaci") return config.indexerUrl.trim().length > 0;
  return config.providerKey.trim().length > 0;
}

export function createBrowserProvider(config: ProviderSettingsConfig): ChainClient {
  if (config.providerType === "yaci") {
    return new YaciProvider(config.indexerUrl.trim());
  }
  if (config.providerType === "koios") {
    const net =
      config.network === "mainnet"
        ? "api"
        : config.network === "preview"
          ? "preview"
          : "preprod";
    return new KoiosProvider(net, config.providerKey.trim());
  }
  if (config.providerType === "blockfrost") {
    return new BlockfrostProvider(config.providerKey.trim());
  }
  // Demeter Blockfrost-compatible endpoint
  const net = config.network === "devnet" ? "preprod" : config.network;
  const url = `https://${config.providerKey.trim()}.cardano-${net}.blockfrost-m1.demeter.run/api/v0`;
  return new BlockfrostProvider(url);
}

export function settingsRefFromConfig(
  config: ProviderSettingsConfig,
): SettingsRef | null {
  if (!config.settingsPolicyId || !config.settingsAddress) return null;
  return {
    policyId: config.settingsPolicyId.trim(),
    tokenName: config.settingsTokenName.trim() || "73657474696e6773",
    address: config.settingsAddress.trim(),
  };
}

export function discoverCip30Wallets(): InstalledWalletInfo[] {
  if (typeof window === "undefined") return [];
  try {
    const installed = BrowserWallet.getInstalledWallets();
    return installed.map((w) => ({
      id: w.id,
      name: w.name,
      icon: w.icon,
      version: w.version,
    }));
  } catch {
    return [];
  }
}

export async function connectCip30Wallet(
  walletInfo: InstalledWalletInfo,
): Promise<ConnectedWalletState> {
  const wallet = await BrowserWallet.enable(walletInfo.id);
  const [address, networkId, balanceAssets] = await Promise.all([
    wallet.getChangeAddress(),
    wallet.getNetworkId(),
    wallet.getBalance(),
  ]);
  const lovelace = BigInt(
    balanceAssets.find((a) => a.unit === "lovelace")?.quantity ?? "0",
  );
  return {
    id: walletInfo.id,
    name: walletInfo.name,
    icon: walletInfo.icon,
    address,
    networkId,
    balanceLovelace: lovelace,
    wallet,
  };
}

export async function fetchLiveProtocolData(
  config: ProviderSettingsConfig,
): Promise<{
  params: StreamProtocolParams;
  streams: ActiveStream[];
}> {
  const settingsRef = settingsRefFromConfig(config);
  if (!settingsRef) {
    throw new Error("Settings policy ID and address are required for Live mode.");
  }
  const provider = createBrowserProvider(config);
  const settingsUtxo = await findSettingsUtxo(provider, settingsRef);
  if (!settingsUtxo?.output.plutusData) {
    throw new Error(`Settings UTxO not found at ${settingsRef.address}.`);
  }
  const { state } = decodeSettings(settingsUtxo.output.plutusData);
  const network = config.network === "mainnet" ? "mainnet" : config.network === "preview" ? "preview" : "preprod";
  const vault = new StreamVaultContract({
    provider,
    network,
    wallet: undefined as never,
    settings: settingsRef,
  });
  const streams = await vault.fetchActiveStreams();
  return { params: state.current, streams };
}

export type LiveOpenStreamDraft = {
  beneficiaryAddress: string;
  amountLovelace: bigint;
  durationMs: number;
  cliffMs: number;
  cancellable: boolean;
};

export async function executeLiveOpenStreams(
  config: ProviderSettingsConfig,
  connected: ConnectedWalletState,
  drafts: LiveOpenStreamDraft[],
): Promise<string> {
  const settingsRef = settingsRefFromConfig(config);
  if (!settingsRef) throw new Error("Missing deployed Settings reference.");
  const provider = createBrowserProvider(config);
  const network =
    config.network === "mainnet"
      ? "mainnet"
      : config.network === "preview"
        ? "preview"
        : "preprod";
  const vault = new StreamVaultContract({
    provider,
    network,
    wallet: connected.wallet,
    settings: settingsRef,
  });
  const employer = addressToCredential(connected.address);
  // Anchor startTime to latest on-chain block time so zero-cliff streams are claimable immediately after confirmation.
  const now = await chainTime(provider);
  const specs: OpenStreamSpec[] = drafts.map((d) => ({
    employer,
    beneficiary: addressToCredential(d.beneficiaryAddress),
    vesting: [{ policyId: "", assetName: "", total: d.amountLovelace }],
    startTime: now,
    cliffTime: now + d.cliffMs,
    endTime: now + d.durationMs,
    recoveryTime: now + d.durationMs + 30 * 86_400_000,
    cancellable: d.cancellable,
  }));
  const built = await vault.openStreams(specs);
  await built.sign();
  await built.submit();
  return built.txHash;
}

export async function executeLiveClaimStream(
  config: ProviderSettingsConfig,
  connected: ConnectedWalletState,
  streamUtxo: UTxO,
): Promise<string> {
  const settingsRef = settingsRefFromConfig(config);
  if (!settingsRef) throw new Error("Missing deployed Settings reference.");
  const provider = createBrowserProvider(config);
  const network =
    config.network === "mainnet"
      ? "mainnet"
      : config.network === "preview"
        ? "preview"
        : "preprod";
  const vault = new StreamVaultContract({
    provider,
    network,
    wallet: connected.wallet,
    settings: settingsRef,
  });
  const built = await vault.claimStream(streamUtxo);
  await built.sign();
  await built.submit();
  return built.txHash;
}

export async function executeLiveCancelEarly(
  config: ProviderSettingsConfig,
  connected: ConnectedWalletState,
  streamUtxo: UTxO,
): Promise<string> {
  const settingsRef = settingsRefFromConfig(config);
  if (!settingsRef) throw new Error("Missing deployed Settings reference.");
  const provider = createBrowserProvider(config);
  const network =
    config.network === "mainnet"
      ? "mainnet"
      : config.network === "preview"
        ? "preview"
        : "preprod";
  const vault = new StreamVaultContract({
    provider,
    network,
    wallet: connected.wallet,
    settings: settingsRef,
  });
  const built = await vault.cancelStreamEarly(streamUtxo);
  await built.sign();
  await built.submit();
  return built.txHash;
}

export function formatShortHash(value: string, lead = 8, tail = 6): string {
  if (value.length <= lead + tail + 3) return value;
  return `${value.slice(0, lead)}...${value.slice(-tail)}`;
}
