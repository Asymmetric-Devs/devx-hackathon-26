import { MeshWallet, type BrowserWallet, type BuiltTx } from "@meshsdk/core";
import {
  AGENT_FLOAT_LOVELACE,
  buildAgentPay,
  buildApplyRevoke,
  buildClose,
  buildRevokeAgent,
  createVault,
  DEFAULT_TREASURY_ADDRESS,
  deriveVault,
  readVaultState,
  type VaultDeployment,
  type VaultProvider,
  type VaultTxInput,
} from "@agentvault/off-chain";
import { config } from "./config";
import { chainPayer } from "./walletSync";
import { txVisible, type TxWatchProvider } from "./txWatch";
import { DEFAULT_APPLY_DELAY_MS, DEMO_PAYMENT_LOVELACE, explainRejection, toVaultPolicy, type AttackKind } from "./logic";
import { blockedSpender, describeTx, SPENDER_REASONS, type TxContext, type TxSummary } from "./insight";
import { cachedTxInfo, createTxInfoCache, type TxInfoCache } from "./txCache";
import { addDeployment, loadAgentMnemonic, saveAgentMnemonic } from "./deployments";
import type { Policy, StoredVault } from "./types";

export const NETWORK = "preprod" as const;
const PREPROD_NETWORK_ID = 0;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Provider = VaultProvider;

/**
 * Wait until a submitted tx is visible through the provider (its outputs are
 * what the next tx reads). `addresses` (the owner's) give a second, faster
 * view: see `txVisible`.
 */
export async function waitForTx(provider: Provider, txHash: string, timeoutMs = 240_000, addresses: string[] = []): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await txVisible(provider as unknown as TxWatchProvider, txHash, addresses)) return;
    await wait(3000);
  }
  throw new Error(`Transaction ${txHash} was not confirmed in time`);
}

async function signSubmitWait(provider: Provider, built: BuiltTx, onSigned?: () => void, ownerAddress?: string): Promise<string> {
  await built.sign();
  onSigned?.();
  await built.submit();
  await waitForTx(provider, built.txHash, undefined, ownerAddress ? [ownerAddress] : []);
  return built.txHash;
}

export { errorText } from "./walletSync";

const ownerInput = (provider: Provider, wallet: BrowserWallet): VaultTxInput => ({
  provider,
  wallet: chainPayer(wallet) as unknown as VaultTxInput["wallet"],
  network: NETWORK,
});

/** The demo agent's MeshWallet, sharing the SAME provider object as the builders. */
export async function agentWallet(provider: Provider, mnemonic: string[]): Promise<MeshWallet> {
  const wallet = new MeshWallet({
    networkId: PREPROD_NETWORK_ID,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: mnemonic },
  });
  await wallet.init();
  return wallet;
}

export type CreateStep = "settings" | "mint" | "fund";
/**
 * What a creation step is doing. "preparing": building or reading the chain
 * (no user action); "signing": the wallet is waiting for the user;
 * "confirming": submitted, waiting for the chain; "done": confirmed.
 */
export type StepPhase = "preparing" | "signing" | "confirming" | "done";
const NEXT_STEP: Record<CreateStep, CreateStep | null> = { settings: "mint", mint: "fund", fund: null };

/**
 * Run the 3 creation txs, reporting each one as it confirms. By default it
 * generates a demo agent and keeps its key in this browser. With `agent` set,
 * the vault is created for that external agent (the chat server's) and no key
 * is stored here.
 */
export async function createVaultFlow(args: {
  provider: Provider;
  wallet: BrowserWallet;
  ownerAddress: string;
  policy: Policy;
  agent?: { address: string; floatLovelace?: number };
  onStep: (step: CreateStep, phase: StepPhase, txHash?: string) => void;
}): Promise<StoredVault> {
  const { provider, wallet, policy, onStep } = args;
  let agentAddress: string;
  if (args.agent) {
    agentAddress = args.agent.address;
  } else {
    const words = MeshWallet.brew() as string[];
    agentAddress = await (await agentWallet(provider, words)).getChangeAddress();
    saveAgentMnemonic(agentAddress, words);
  }

  onStep("settings", "preparing");
  const hashes: string[] = [];
  const toStored = (deployment: VaultDeployment): StoredVault => {
    const vault = deriveVault(deployment);
    return {
      id: `${deployment.walletSeed.txHash}#${deployment.walletSeed.outputIndex}`,
      createdAt: new Date().toISOString(),
      network: NETWORK,
      vaultAddress: vault.wallet.address,
      policyId: vault.wallet.unit.slice(0, 56),
      ownerAddress: args.ownerAddress,
      deployment,
      createTxs: [...hashes],
    };
  };
  const deployment = await createVault(
    ownerInput(provider, wallet),
    {
      agentAddress,
      policy: toVaultPolicy(policy),
      treasuryAddress: config.treasuryAddress || DEFAULT_TREASURY_ADDRESS,
      applyDelay: DEFAULT_APPLY_DELAY_MS,
      agentFloatLovelace: args.agent?.floatLovelace ?? AGENT_FLOAT_LOVELACE,
      fundLovelace: Number(policy.initialDepositLovelace),
    },
    async (built, step) => {
      onStep(step, "signing");
      const hash = await signSubmitWait(provider, built, () => onStep(step, "confirming"), args.ownerAddress);
      hashes.push(hash);
      onStep(step, "done", hash);
      // Until the next tx is built and handed to the wallet there is nothing to sign.
      const next = NEXT_STEP[step];
      if (next) onStep(next, "preparing");
      return hash;
    },
    // The vault exists from here on: keep it even if the funding tx fails.
    (d) => addDeployment(toStored(d)),
  );
  const stored = toStored(deployment);
  addDeployment(stored);
  return stored;
}

export type PaymentKind = "valid" | AttackKind;
export interface PaymentOutcome {
  ok: boolean;
  txHash?: string;
  reason?: string;
  recipient: string;
  lovelace: bigint;
}

/** A fresh, valid, non-allowed testnet address (the agent's own would be allowed). */
async function randomRecipient(provider: Provider): Promise<string> {
  const w = await agentWallet(provider, MeshWallet.brew() as string[]);
  return w.getChangeAddress();
}

/**
 * Run an agent payment. A valid one is submitted; a malicious one is expected
 * to be rejected during script evaluation, which is surfaced as the reason.
 */
export async function agentPayment(args: {
  provider: Provider;
  stored: StoredVault;
  kind: PaymentKind;
}): Promise<PaymentOutcome> {
  const { provider, stored, kind } = args;
  const d = stored.deployment;
  const mnemonic = loadAgentMnemonic(d.agentAddress);
  if (!mnemonic) throw new Error("This browser has no key for the vault's agent (it was created elsewhere).");
  const agent = await agentWallet(provider, mnemonic);
  const input: VaultTxInput = { provider, wallet: agent, network: NETWORK };

  let recipient = d.policy.allowedRecipients[0];
  let lovelace = BigInt(DEMO_PAYMENT_LOVELACE);
  if (kind === "recipient") recipient = await randomRecipient(provider);
  if (kind === "budget") {
    const state = await readVaultState(provider, d);
    lovelace = state.periodRemaining + 1_000_000n;
  }
  try {
    const { built } = await buildAgentPay(input, d, recipient, lovelace);
    // The build itself passed script evaluation: if this was meant to be
    // malicious, the on-chain rule did not stop it, which the UI must say.
    const txHash = await signSubmitWait(provider, built);
    return { ok: true, txHash, recipient, lovelace };
  } catch (e) {
    const spender = blockedSpender(e, deriveVault(d).spenderHashes);
    const reason = spender
      ? `Rejected on-chain: ${SPENDER_REASONS[spender]}.`
      : explainRejection(e, kind === "valid" ? undefined : kind);
    return { ok: false, reason, recipient, lovelace };
  }
}

export async function proposeRevoke(provider: Provider, wallet: BrowserWallet, d: VaultDeployment) {
  const { built, applyAfter } = await buildRevokeAgent(ownerInput(provider, wallet), d);
  const txHash = await signSubmitWait(provider, built);
  return { txHash, applyAfter };
}

export async function applyRevoke(provider: Provider, wallet: BrowserWallet, d: VaultDeployment) {
  return signSubmitWait(provider, await buildApplyRevoke(ownerInput(provider, wallet), d));
}

export async function closeVault(provider: Provider, wallet: BrowserWallet, d: VaultDeployment) {
  return signSubmitWait(provider, await buildClose(ownerInput(provider, wallet), d));
}

export interface HistoryItem { txHash: string; time?: number; valid?: boolean }

/** Vault transactions seen by the provider, newest first (empty if it cannot list them). */
export async function vaultHistory(provider: Provider, vaultAddress: string): Promise<HistoryItem[]> {
  try {
    const txs = await provider.fetchAddressTxs(vaultAddress);
    return txs
      .map((t) => ({ txHash: t.hash, time: t.blockTime, valid: t.validContract }))
      .sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
  } catch {
    return [];
  }
}

export interface ActivityItem { txHash: string; time?: number; summary: TxSummary | null }

/** Address labels and roles of a deployment, for naming activity rows. */
export function vaultContext(d: VaultDeployment, labels: { supplier?: string } = {}): TxContext {
  const recipients = d.policy.allowedRecipients;
  const map: Record<string, string> = {
    [d.treasuryAddress]: "Treasury",
    [d.agentAddress]: "Agent",
  };
  recipients.forEach((r, i) => { map[r] = recipients.length === 1 ? (labels.supplier ?? "Supplier") : `Recipient ${i + 1}`; });
  return { vault: deriveVault(d).wallet.address, labels: map, recipients, treasury: d.treasuryAddress };
}

const txInfoCache: TxInfoCache<Awaited<ReturnType<Provider["fetchTxInfo"]>>> = createTxInfoCache();

/**
 * The newest vault transactions with a one-line summary each (summary is null if the tx cannot be read).
 * Request budget: one history call per poll; the per-tx lookups are cached by hash, so only new txs cost a request.
 */
export async function vaultActivity(provider: Provider, d: VaultDeployment, limit = 8): Promise<ActivityItem[]> {
  const ctx = vaultContext(d);
  const items = (await vaultHistory(provider, ctx.vault)).slice(0, limit);
  return Promise.all(items.map(async (h) => {
    try {
      return { txHash: h.txHash, time: h.time, summary: describeTx(await cachedTxInfo(provider, h.txHash, txInfoCache), ctx) };
    } catch {
      return { txHash: h.txHash, time: h.time, summary: null };
    }
  }));
}
