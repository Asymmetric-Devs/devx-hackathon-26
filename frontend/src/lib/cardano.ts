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
  ReceiptRecord,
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
export const PREPROD_STREAM_VAULT_ADDRESS =
  "addr_test1wrgx2wlrtdp4wc7d8k9mgfpsz5p5nlzxeykqmlcsghfph9g64d239";

export function hasEnvManagedProvider(): boolean {
  const envProxyUrl = (import.meta.env.VITE_PROVIDER_PROXY_URL || "").trim();
  const envProviderKey = (import.meta.env.VITE_PROVIDER_KEY || "").trim();
  return envProxyUrl.length > 0 || envProviderKey.length > 0;
}

export function loadProviderConfig(): ProviderSettingsConfig {
  const envProxyUrl = (import.meta.env.VITE_PROVIDER_PROXY_URL || "").trim();
  const envProviderKey = (import.meta.env.VITE_PROVIDER_KEY || "").trim();
  const defaultProviderType: ProviderType =
    envProxyUrl && !envProviderKey
      ? "proxy"
      : ((import.meta.env.VITE_PROVIDER_TYPE || "blockfrost") as ProviderType);

  const defaults: ProviderSettingsConfig = {
    network: (import.meta.env.VITE_CARDANO_NETWORK || "preprod") as CardanoNetworkName,
    providerType: defaultProviderType,
    providerKey: envProviderKey,
    proxyUrl: envProxyUrl,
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
    const useManagedProxy = envProxyUrl.length > 0 && !parsed.providerKey;
    return {
      ...defaults,
      ...parsed,
      providerType: useManagedProxy
        ? "proxy"
        : parsed.providerType || defaults.providerType,
      providerKey: parsed.providerKey || defaults.providerKey,
      proxyUrl: useManagedProxy
        ? envProxyUrl
        : parsed.proxyUrl || defaults.proxyUrl,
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
  if (config.providerType === "proxy") return config.proxyUrl.trim().length > 0;
  if (config.providerType === "yaci") return config.indexerUrl.trim().length > 0;
  return config.providerKey.trim().length > 0;
}

export function createBrowserProvider(config: ProviderSettingsConfig): ChainClient {
  if (config.providerType === "proxy") {
    return new BlockfrostProvider(config.proxyUrl.trim().replace(/\/+$/, ""));
  }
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

type BlockfrostAddrTx = {
  tx_hash: string;
  block_time: number;
};

type BlockfrostTxUtxos = {
  inputs?: Array<{
    address?: string;
    amount?: Array<{ unit: string; quantity: string }>;
  }>;
  outputs?: Array<{
    address?: string;
    amount?: Array<{ unit: string; quantity: string }>;
  }>;
};

function sumLovelaceAt(
  entries: Array<{ address?: string; amount?: Array<{ unit: string; quantity: string }> }> | undefined,
  targetAddress: string,
): bigint {
  if (!entries) return 0n;
  let total = 0n;
  for (const e of entries) {
    if (e.address === targetAddress) {
      const lovelace = e.amount?.find((a) => a.unit === "lovelace")?.quantity;
      if (lovelace) total += BigInt(lovelace);
    }
  }
  return total;
}

async function fetchLiveVaultReceipts(
  provider: ChainClient,
  vaultAddress: string,
): Promise<ReceiptRecord[]> {
  try {
    const txs = (await provider.get(
      `addresses/${vaultAddress}/transactions?order=desc&count=8`,
    )) as BlockfrostAddrTx[];
    if (!Array.isArray(txs) || txs.length === 0) return [];

    const records = await Promise.all(
      txs.slice(0, 6).map(async (tx): Promise<ReceiptRecord | null> => {
        try {
          const io = (await provider.get(
            `txs/${tx.tx_hash}/utxos`,
          )) as BlockfrostTxUtxos;
          const vaultIn = sumLovelaceAt(io.inputs, vaultAddress);
          const vaultOut = sumLovelaceAt(io.outputs, vaultAddress);
          const tsMs = Number(tx.block_time) * 1000;

          if (vaultIn === 0n && vaultOut > 0n) {
            return {
              id: `onchain-${tx.tx_hash}`,
              kind: "open_fee",
              timestampMs: tsMs,
              amountAda: (Number(vaultOut) / 1_000_000).toFixed(6),
              counterparty: "stream_vault (Preprod)",
              txHash: tx.tx_hash,
              note: "Stream opened & locked in stream_vault (FeeReceipt verified)",
              noteEs: "Stream abierto y bloqueado en stream_vault (FeeReceipt validado)",
            };
          }

          if (vaultIn > 0n && vaultOut > 0n) {
            const withdrawn = vaultIn > vaultOut ? vaultIn - vaultOut : 0n;
            return {
              id: `onchain-${tx.tx_hash}`,
              kind: "claim",
              timestampMs: tsMs,
              amountAda: (Number(withdrawn) / 1_000_000).toFixed(6),
              counterparty: "Beneficiary claim (Preprod)",
              txHash: tx.tx_hash,
              note: "Partial withdrawal (continuing stream NFT preserved)",
              noteEs: "Retiro parcial confirmado (NFT del stream preservado)",
            };
          }

          if (vaultIn > 0n && vaultOut === 0n) {
            return {
              id: `onchain-${tx.tx_hash}`,
              kind: "claim",
              timestampMs: tsMs,
              amountAda: (Number(vaultIn) / 1_000_000).toFixed(6),
              counterparty: "Vault closed (Preprod)",
              txHash: tx.tx_hash,
              note: "Final claim / early cancel settled — stream NFT burned (-1)",
              noteEs: "Retiro final o cancelación liquidada — NFT quemado (-1)",
            };
          }

          return null;
        } catch {
          return null;
        }
      }),
    );

    return records.filter((r): r is ReceiptRecord => r !== null);
  } catch {
    return [];
  }
}

export async function fetchLiveProtocolData(
  config: ProviderSettingsConfig,
): Promise<{
  params: StreamProtocolParams;
  streams: ActiveStream[];
  receipts: ReceiptRecord[];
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
  const network =
    config.network === "mainnet"
      ? "mainnet"
      : config.network === "preview"
        ? "preview"
        : "preprod";
  const vault = new StreamVaultContract({
    provider,
    network,
    wallet: undefined as never,
    settings: settingsRef,
  });
  const [streams, receipts] = await Promise.all([
    vault.fetchActiveStreams(),
    fetchLiveVaultReceipts(provider, vault.getScripts().address),
  ]);
  return { params: state.current, streams, receipts };
}

export type LiveOpenStreamDraft = {
  beneficiaryAddress: string;
  amountLovelace: bigint;
  durationMs: number;
  cliffMs: number;
  cancellable: boolean;
};

export function formatWalletError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "object" && err !== null) {
    if ("info" in err && typeof (err as { info: unknown }).info === "string") {
      return (err as { info: string }).info;
    }
    if ("message" in err && typeof (err as { message: unknown }).message === "string") {
      return (err as { message: string }).message;
    }
    try {
      return JSON.stringify(err);
    } catch {
      return fallback;
    }
  }
  return typeof err === "string" ? err : fallback;
}

export async function executeLiveOpenStreams(
  config: ProviderSettingsConfig,
  connected: ConnectedWalletState,
  drafts: LiveOpenStreamDraft[],
  onProgress?: (stage: string) => void,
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

  onProgress?.("1/4 · Reading Preprod time & Settings...");
  console.info("[CardanoStream] 1/4 Reading Preprod time & Settings...");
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

  onProgress?.("2/4 · Building & evaluating Plutus V3 tx...");
  console.info("[CardanoStream] 2/4 Building & evaluating Plutus V3 tx...");
  const built = await vault.openStreams(specs);

  onProgress?.("3/4 · Waiting for Lace signature (open Lace)...");
  console.info("[CardanoStream] 3/4 Waiting for Lace signature...", built.txHash);
  await built.sign();

  onProgress?.("4/4 · Submitting tx to Cardano Preprod...");
  console.info("[CardanoStream] 4/4 Submitting tx to Cardano Preprod...");
  await built.submit();
  console.info("[CardanoStream] Submitted txHash:", built.txHash);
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
