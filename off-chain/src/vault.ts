import {
  type Asset,
  applyParamsToScript,
  type BuiltTx,
  deserializeAddress,
  deserializeDatum,
  type IFetcher,
  type ISubmitter,
  networkConfig,
  type NetworkInput,
  type PartEntry,
  type PlutusScript,
  pubKeyAddress,
  resolveScriptHash,
  serializeAddressObj,
  serializeNativeScript,
  spend,
  stringToHex,
  toMeshUtxo,
  TxBuilder,
  TxBuildError,
  type TxWallet,
  type UTxO,
  output,
} from "@meshsdk/core";
import {
  applyParts,
  type Credential,
  fullRecipientAllowListScript,
  launchParts,
  lovelaceSpendingPeriodLimitScript,
  feeCapScript,
  proposalTiming,
  proposeParts,
  SETTINGS_TOKEN_NAME,
  type SettingsDatum,
  settingsDatumToData,
  settingsScript,
  settingsScriptAddress,
  slotStart,
  smartWalletScript,
  smartWalletScriptAddress,
  spendingPeriodStateToData,
  type WalletDatum,
  walletCloseParts,
  walletConfigToData,
  walletDepositParts,
  walletMintParts,
  walletSpendParts,
  credentialToData,
} from "@contracts-library/meshjs";

import { findValidator, requireBundledBlueprint } from "./blueprint.js";

// AgentVault core: a vault is a contracts-library smart wallet (see
// ../../spec/agentvault.md) composed of one Settings instance (the agent is its
// only member), the wallet itself, and four spender scripts. Everything here
// is derived from a small JSON-serialisable `VaultDeployment`, so a backend, a
// CLI and a browser all rebuild the same scripts. This module has no Node-only
// dependencies; the blueprint is bundled at build time (./blueprint.ts).

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** The vault NFT's asset name (hex of "AgentVault"). */
export const VAULT_TOKEN_NAME = stringToHex("AgentVault");

/** ADA sent to the agent at vault creation, for fees and collateral. */
export const AGENT_FLOAT_LOVELACE = 10_000_000;

/**
 * Smallest allowed `maxAccrued`. A settlement output to the treasury carries
 * exactly `accrued + charge` (more would make the on-chain state negative), so
 * it must itself clear the minimum UTxO value; settlement only happens above
 * `maxAccrued`, hence the floor.
 */
export const MIN_MAX_ACCRUED_LOVELACE = 2_000_000;

/** How long an agent payment stays valid (capped at the period's end). */
export const AGENT_PAY_TTL_MS = 5 * 60_000;

/** How long a propose transaction stays valid; apply waits for it to end. */
export const PROPOSE_TTL_MS = 180_000;

/**
 * Placeholder preprod treasury: a payment key hash nobody holds a key for.
 * Replace it with the real treasury address (env `TREASURY_ADDRESS`, see
 * ./node.ts) before accepting fees on a real deployment.
 */
export const DEFAULT_TREASURY_ADDRESS = serializeAddressObj(
  pubKeyAddress("7472656173757279".repeat(3) + "74726561", undefined, false),
  0,
);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Where transactions are read from and submitted to (Blockfrost, Yaci, ...). */
export type VaultProvider = IFetcher & ISubmitter;

export type TxRef = { txHash: string; outputIndex: number };

export type VaultPolicy = {
  /** Lovelace the agent may spend per period (settlements to the treasury count). */
  budgetLovelace: number;
  /** Period length in POSIX ms; periods are fixed multiples of it. */
  intervalMs: number;
  /** Bech32 addresses the agent may pay. The treasury is added; the agent is NOT. */
  allowedRecipients: string[];
  /** Highest network fee (lovelace) an agent spend may pay. */
  maxNetworkFee: number;
  /** Protocol fee in basis points of every payout, 1..=1000. */
  feeBps: number;
  /** Unpaid protocol fee (lovelace) above which a spend must settle it. */
  maxAccrued: number;
};

/** Everything needed to re-derive every script and address of a vault. */
/**
 * Where the vault's five scripts sit as reference scripts (see
 * `publishReferenceScripts`). Optional on a deployment: without it every
 * transaction carries the scripts inline.
 */
export type ReferenceScripts = {
  wallet: TxRef;
  periodLimit: TxRef;
  allowList: TxRef;
  feeCap: TxRef;
  protocolFee: TxRef;
};

export type VaultDeployment = {
  settingsSeed: TxRef;
  walletSeed: TxRef;
  ownerKeyHash: string;
  /**
   * The agent's address (its wallet's change address). Used for the Settings
   * member key and the ADA float only: it is NOT on the allow list, so the
   * agent cannot pay vault funds to itself.
   */
  agentAddress: string;
  policy: VaultPolicy;
  treasuryAddress: string;
  /** 0 for test networks, 1 for mainnet. */
  networkId: 0 | 1;
  /** Minimum ms between proposing a Settings change and applying it. */
  applyDelay: number;
  /**
   * Reference-script UTxOs of the wallet and spender scripts. Not an input of
   * any script hash: adding or removing it never changes the vault.
   */
  referenceScripts?: ReferenceScripts;
};

export type DerivedVault = {
  deployment: VaultDeployment;
  agentKeyHash: string;
  /** The full allow list: policy recipients + treasury (never the agent). */
  allowedAddresses: string[];
  settings: { script: PlutusScript; hash: string; address: string };
  wallet: {
    script: PlutusScript;
    hash: string;
    address: string;
    /** The vault NFT unit (policy id + token name). */
    unit: string;
  };
  /** The four spenders, in datum order. */
  spenders: {
    periodLimit: PlutusScript;
    allowList: PlutusScript;
    feeCap: PlutusScript;
    protocolFee: PlutusScript;
  };
  spenderScripts: PlutusScript[];
  spenderHashes: {
    periodLimit: string;
    allowList: string;
    feeCap: string;
    protocolFee: string;
  };
};

export type ProtocolFeeParams = {
  wallet: Credential;
  walletTokenName: string;
  treasury: Credential;
  feeBps: number;
  maxAccrued: number;
};

/** The mutable state of the vault's two stateful spenders. */
export type VaultDatumState = {
  period: number;
  accSpend: number;
  accrued: number;
};

export type VaultTxInput = {
  /** Reads chain state and submits. Share it with the wallet (see ./node.ts). */
  provider: VaultProvider;
  /** The wallet that pays and signs (the owner, or the agent for payments). */
  wallet: TxWallet;
  /** "preview" | "preprod" | "mainnet", or a devnet's `customNetwork(...)`. */
  network: NetworkInput;
};

// ---------------------------------------------------------------------------
// Fee helpers (mirror on-chain/lib/agentvault/protocol_fee_logic.ak)
// ---------------------------------------------------------------------------

const BPS_DENOMINATOR = 10_000n;

/** `ceil(base * bps / 10_000)`. */
export function computeCharge(base: bigint, bps: number | bigint): bigint {
  if (base < 0n) throw new Error("base must be non-negative");
  return (base * BigInt(bps) + BPS_DENOMINATOR - 1n) / BPS_DENOMINATOR;
}

/**
 * The state after a spend: `accrued + charge(max(0, outflow - paid)) - paid`.
 * `outflow` is the wallet's lovelace outflow (payout plus anything paid to the
 * treasury), `paid` the tagged treasury output.
 */
export function nextAccrued(args: {
  accrued: bigint;
  outflow: bigint;
  paid: bigint;
  feeBps: number | bigint;
}): bigint {
  const base = args.outflow > args.paid ? args.outflow - args.paid : 0n;
  return args.accrued + computeCharge(base, args.feeBps) - args.paid;
}

/**
 * Whether paying `payout` without settling would push the accrued fee past
 * `maxAccrued`, so the spend must carry a tagged treasury output.
 */
export function needsSettlement(args: {
  accrued: bigint;
  payout: bigint;
  feeBps: number | bigint;
  maxAccrued: bigint;
}): boolean {
  return (
    nextAccrued({
      accrued: args.accrued,
      outflow: args.payout,
      paid: 0n,
      feeBps: args.feeBps,
    }) > args.maxAccrued
  );
}

/** The treasury output that brings the state back to 0: `accrued + charge(payout)`. */
export function settlementAmount(args: {
  accrued: bigint;
  payout: bigint;
  feeBps: number | bigint;
}): bigint {
  return args.accrued + computeCharge(args.payout, args.feeBps);
}

// ---------------------------------------------------------------------------
// Period helpers (mirror lovelace_spending_period_limit)
// ---------------------------------------------------------------------------

/** End of the fixed period containing `time`: `(time / interval + 1) * interval`. */
export function periodEnd(time: number, intervalMs: number): number {
  return (Math.floor(time / intervalMs) + 1) * intervalMs;
}

/** The period state after spending `txSpend` in the period containing `validFrom`. */
export function nextPeriodState(
  current: { period: number; accSpend: number },
  validFrom: number,
  intervalMs: number,
  txSpend: number,
): { period: number; accSpend: number } {
  const period = periodEnd(validFrom, intervalMs);
  return {
    period,
    accSpend: (current.period === period ? current.accSpend : 0) + txSpend,
  };
}

// ---------------------------------------------------------------------------
// Scripts and derivation
// ---------------------------------------------------------------------------

/** `protocol_fee` with its parameters applied, from the bundled blueprint. */
export function protocolFeeScript(params: ProtocolFeeParams): PlutusScript {
  const code = findValidator(requireBundledBlueprint(), "protocol_fee.protocol_fee.withdraw");
  return {
    code: applyParamsToScript(
      code,
      [
        credentialToData(params.wallet),
        params.walletTokenName,
        credentialToData(params.treasury),
        params.feeBps,
        params.maxAccrued,
      ],
      "Mesh",
    ),
    version: "V3",
  };
}

/** The payment key hash behind an address (throws for a script address). */
export function keyHashOf(address: string): string {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) throw new Error(`Address ${address} has no payment key hash`);
  return pubKeyHash;
}

function paymentCredentialOf(address: string): Credential {
  const { pubKeyHash, scriptHash } = deserializeAddress(address);
  if (pubKeyHash) return { kind: "key", hash: pubKeyHash };
  if (scriptHash) return { kind: "script", hash: scriptHash };
  throw new Error(`Address ${address} has no payment credential`);
}

/**
 * An error raised by an off-chain check before any script runs. Rule
 * violations the scripts must catch never throw this, which lets tests tell a
 * script rejection from a pre-check.
 */
export class VaultPreCheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VaultPreCheckError";
  }
}

/**
 * Throws on a policy the on-chain scripts would refuse or that cannot work.
 * With `agentAddress`, also refuses a policy that allows paying the agent.
 */
export function validatePolicy(policy: VaultPolicy, agentAddress?: string): void {
  const positiveInt = (n: number, name: string) => {
    if (!Number.isSafeInteger(n) || n <= 0) throw new VaultPreCheckError(`${name} must be a positive integer`);
  };
  positiveInt(policy.budgetLovelace, "budgetLovelace");
  positiveInt(policy.intervalMs, "intervalMs");
  positiveInt(policy.maxNetworkFee, "maxNetworkFee");
  if (!Number.isSafeInteger(policy.feeBps) || policy.feeBps < 1 || policy.feeBps > 1000) {
    throw new VaultPreCheckError("feeBps must be an integer in 1..=1000");
  }
  if (!Number.isSafeInteger(policy.maxAccrued) || policy.maxAccrued < MIN_MAX_ACCRUED_LOVELACE) {
    throw new VaultPreCheckError(`maxAccrued must be at least ${MIN_MAX_ACCRUED_LOVELACE} lovelace`);
  }
  if (agentAddress !== undefined) {
    const agent = paymentCredentialOf(agentAddress);
    for (const recipient of policy.allowedRecipients) {
      const c = paymentCredentialOf(recipient);
      if (c.kind === agent.kind && c.hash === agent.hash) {
        throw new VaultPreCheckError(
          `allowedRecipients must not include the agent's own address (${recipient})`,
        );
      }
    }
  }
}

/**
 * The recipients the allow list holds, deduplicated, treasury included. The
 * agent's address is deliberately absent: an agent payment has no agent-owned
 * output (the vault pays the network fee, see `agentPayParts`).
 */
export function allowedAddressesOf(
  deployment: Pick<VaultDeployment, "policy" | "treasuryAddress">,
): string[] {
  return [...new Set([...deployment.policy.allowedRecipients, deployment.treasuryAddress])];
}

/** The vault's Settings script: depends only on its seed, the owner and the delay. */
export function vaultSettingsScript(
  d: Pick<VaultDeployment, "settingsSeed" | "ownerKeyHash" | "applyDelay">,
): PlutusScript {
  return settingsScript({
    seedUtxo: d.settingsSeed,
    proposeAuth: { kind: "key", hash: d.ownerKeyHash },
    applyAuth: { kind: "key", hash: d.ownerKeyHash },
    applyDelay: d.applyDelay,
    settingsTokenName: SETTINGS_TOKEN_NAME,
  });
}

/** Derive every script, hash and address of a vault. Deterministic and offline. */
export function deriveVault(deployment: VaultDeployment): DerivedVault {
  validatePolicy(deployment.policy, deployment.agentAddress);
  const { policy, networkId } = deployment;
  const agentKeyHash = keyHashOf(deployment.agentAddress);

  const settingsScr = vaultSettingsScript(deployment);
  const settingsHash = resolveScriptHash(settingsScr.code, settingsScr.version);

  const walletScr = smartWalletScript({
    seedUtxo: deployment.walletSeed,
    settingsPolicy: settingsHash,
    settingsTokenName: SETTINGS_TOKEN_NAME,
    walletTokenName: VAULT_TOKEN_NAME,
    admin: { kind: "key", hash: deployment.ownerKeyHash },
  });
  const walletHash = resolveScriptHash(walletScr.code, walletScr.version);
  const walletCredential: Credential = { kind: "script", hash: walletHash };

  const allowedAddresses = allowedAddressesOf(deployment);
  const spenders = {
    periodLimit: lovelaceSpendingPeriodLimitScript({
      wallet: walletCredential,
      walletTokenName: VAULT_TOKEN_NAME,
      interval: policy.intervalMs,
      maxSpend: policy.budgetLovelace,
    }),
    allowList: fullRecipientAllowListScript({
      wallet: walletCredential,
      walletTokenName: VAULT_TOKEN_NAME,
      allowed: allowedAddresses,
    }),
    feeCap: feeCapScript({
      wallet: walletCredential,
      walletTokenName: VAULT_TOKEN_NAME,
      maxFee: policy.maxNetworkFee,
    }),
    protocolFee: protocolFeeScript({
      wallet: walletCredential,
      walletTokenName: VAULT_TOKEN_NAME,
      treasury: paymentCredentialOf(deployment.treasuryAddress),
      feeBps: policy.feeBps,
      maxAccrued: policy.maxAccrued,
    }),
  };
  const hashOf = (s: PlutusScript) => resolveScriptHash(s.code, s.version);

  return {
    deployment,
    agentKeyHash,
    allowedAddresses,
    settings: {
      script: settingsScr,
      hash: settingsHash,
      address: settingsScriptAddress(settingsScr, networkId),
    },
    wallet: {
      script: walletScr,
      hash: walletHash,
      address: smartWalletScriptAddress(walletScr, networkId),
      unit: walletHash + VAULT_TOKEN_NAME,
    },
    spenders,
    spenderScripts: [
      spenders.periodLimit,
      spenders.allowList,
      spenders.feeCap,
      spenders.protocolFee,
    ],
    spenderHashes: {
      periodLimit: hashOf(spenders.periodLimit),
      allowList: hashOf(spenders.allowList),
      feeCap: hashOf(spenders.feeCap),
      protocolFee: hashOf(spenders.protocolFee),
    },
  };
}

// ---------------------------------------------------------------------------
// Datums
// ---------------------------------------------------------------------------

/** The wallet datum for a vault in state `state` (spenders in a fixed order). */
export function vaultWalletDatum(vault: DerivedVault, state: VaultDatumState): WalletDatum {
  const h = vault.spenderHashes;
  return {
    spenders: [
      {
        scriptHash: h.periodLimit,
        data: spendingPeriodStateToData({ period: state.period, accSpend: state.accSpend }),
      },
      { scriptHash: h.allowList, data: 0 },
      { scriptHash: h.feeCap, data: 0 },
      { scriptHash: h.protocolFee, data: state.accrued },
    ],
    depositors: [],
  };
}

/** The state of a freshly created vault. */
export const INITIAL_VAULT_STATE: VaultDatumState = { period: 0, accSpend: 0, accrued: 0 };

type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  int?: number | bigint;
  bytes?: string;
  list?: PlutusJson[];
  map?: { k: PlutusJson; v: PlutusJson }[];
};

const num = (v: PlutusJson | undefined, what: string): number => {
  if (v?.int === undefined) throw new Error(`${what} is not an integer`);
  return Number(v.int);
};

/** Decode a vault wallet UTxO's inline datum into the spenders' state. */
export function decodeVaultDatum(vault: DerivedVault, datumCbor: string): VaultDatumState {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  const entries = json.fields?.[0]?.map ?? [];
  const find = (hash: string) => {
    const entry = entries.find((e) => e.k.bytes === hash);
    if (!entry) throw new Error(`Wallet datum has no spender ${hash}: not this vault's datum`);
    return entry.v;
  };
  const h = vault.spenderHashes;
  const period = find(h.periodLimit);
  return {
    period: num(period.fields?.[0], "period"),
    accSpend: num(period.fields?.[1], "acc_spend"),
    accrued: num(find(h.protocolFee), "accrued"),
  };
}

export type SettingsConfigState = {
  members: string[];
  threshold: number;
  pending: { members: string[]; threshold: number; applyAfter: number } | null;
};

function decodeConfig(value: PlutusJson | undefined): { members: string[]; threshold: number } {
  const members = (value?.fields?.[0]?.list ?? []).map((m) => m.bytes ?? "");
  return { members, threshold: num(value?.fields?.[1], "threshold") };
}

/** Decode the Settings UTxO's datum: the wallet's signer config and any proposal. */
export function decodeSettingsDatum(datumCbor: string): SettingsConfigState {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  const [current, next, nextApply] = json.fields ?? [];
  const some = (v: PlutusJson | undefined) =>
    Number(v?.constructor) === 0 ? v?.fields?.[0] : undefined;
  const nextValue = some(next);
  const nextApplyValue = some(nextApply);
  return {
    ...decodeConfig(current),
    pending:
      nextValue && nextApplyValue
        ? { ...decodeConfig(nextValue), applyAfter: num(nextApplyValue, "next_apply") }
        : null,
  };
}

function settingsDatumOf(state: SettingsConfigState): SettingsDatum {
  return {
    current: walletConfigToData(state),
    next: state.pending ? walletConfigToData(state.pending) : null,
    nextApply: state.pending ? state.pending.applyAfter : null,
  };
}

// ---------------------------------------------------------------------------
// Parts (pure: no chain access; builders below feed them)
// ---------------------------------------------------------------------------

/** The Settings launch: the agent is the only member (threshold 1). */
export function launchSettingsParts(args: {
  deployment: Pick<
    VaultDeployment,
    "settingsSeed" | "ownerKeyHash" | "applyDelay" | "networkId"
  >;
  agentKeyHash: string;
  seedUtxo: UTxO;
}): PartEntry[] {
  const datum: SettingsDatum = {
    current: walletConfigToData({ members: [args.agentKeyHash], threshold: 1 }),
    next: null,
    nextApply: null,
  };
  return launchParts({
    script: vaultSettingsScript(args.deployment),
    seedUtxo: args.seedUtxo,
    datum,
    applyAuth: { kind: "key", hash: args.deployment.ownerKeyHash },
    networkId: args.deployment.networkId,
  });
}

/**
 * The library's mint puts a fixed 1.5 ADA on the wallet output, which is below
 * the minimum UTxO for the vault's datum (four spenders). Raise it.
 */
export const WALLET_OUTPUT_LOVELACE = 2_000_000;

function withWalletMinLovelace(parts: PartEntry[]): PartEntry[] {
  const walk = (entry: unknown): unknown => {
    if (Array.isArray(entry)) return entry.map(walk);
    const part = entry as { kind?: string; label?: string; output?: { amount?: { coin?: string } } };
    if (part?.kind === "output" && part.label === "wallet" && part.output?.amount) {
      return {
        ...part,
        output: {
          ...part.output,
          amount: { ...part.output.amount, coin: WALLET_OUTPUT_LOVELACE.toString() },
        },
      };
    }
    return entry;
  };
  return walk(parts) as PartEntry[];
}


// ---------------------------------------------------------------------------
// Reference scripts
// ---------------------------------------------------------------------------

/**
 * The native script that guards the reference-script outputs: the owner's
 * signature. Only the owner can spend them (`Close` does, refunding the
 * min-ADA); wallets do not list them as ordinary funds because the payment
 * credential is a script. Should the owner (or a thief of the key) remove them,
 * transactions fall back to inline scripts: validity is by script hash, so
 * there is no security impact.
 */
export function referenceScriptsNativeScript(ownerKeyHash: string) {
  return { type: "sig" as const, keyHash: ownerKeyHash };
}

export function referenceScriptsAddress(ownerKeyHash: string, networkId: 0 | 1): string {
  return serializeNativeScript(referenceScriptsNativeScript(ownerKeyHash), undefined, networkId).address;
}

type ScriptName = keyof ReferenceScripts;

/** The vault's five scripts by role, in publishing order. */
export function vaultScriptsByName(vault: DerivedVault): Record<ScriptName, PlutusScript> {
  return {
    wallet: vault.wallet.script,
    periodLimit: vault.spenders.periodLimit,
    allowList: vault.spenders.allowList,
    feeCap: vault.spenders.feeCap,
    protocolFee: vault.spenders.protocolFee,
  };
}

const SCRIPT_NAMES: ScriptName[] = ["wallet", "periodLimit", "allowList", "feeCap", "protocolFee"];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Uint8Array);

/**
 * Use the vault's reference scripts in `parts` (when the deployment has them):
 * every witness that attaches one of the five scripts inline points at its
 * reference UTxO instead. Scripts that are not published (Settings) stay
 * inline. The scripts, and so their hashes, are the same.
 */
export function withReferenceScripts(vault: DerivedVault, parts: PartEntry[]): PartEntry[] {
  const refs = vault.deployment.referenceScripts;
  if (!refs) return parts;
  const byHash = new Map<string, TxRef>();
  for (const name of SCRIPT_NAMES) {
    const script = vaultScriptsByName(vault)[name];
    byHash.set(resolveScriptHash(script.code, script.version), refs[name]);
  }
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (!isRecord(node)) return node;
    const ref = node.type === "attached" ? byHash.get(String(node.scriptHash)) : undefined;
    if (ref !== undefined) {
      return {
        type: "reference",
        input: { transaction_id: ref.txHash, index: ref.outputIndex },
        version: node.version,
        scriptHash: node.scriptHash,
      };
    }
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v)]));
  };
  return walk(parts) as PartEntry[];
}

/** One transaction that publishes `script` as a reference script (output 0 of its outputs at the address). */
export function publishScriptParts(vault: DerivedVault, name: ScriptName): PartEntry[] {
  return [
    output({
      address: referenceScriptsAddress(vault.deployment.ownerKeyHash, vault.deployment.networkId),
      value: {},
      scriptRef: vaultScriptsByName(vault)[name],
    }),
  ];
}

/**
 * Mint the vault NFT, register the four spenders, and send the agent its ADA
 * float. The vault holds only the minimum ADA after this; fund it with a
 * deposit.
 */
export function mintVaultParts(
  vault: DerivedVault,
  walletSeedUtxo: UTxO,
  agentFloatLovelace: number = AGENT_FLOAT_LOVELACE,
): PartEntry[] {
  return [
    withWalletMinLovelace(
      walletMintParts({
        script: vault.wallet.script,
        walletTokenName: VAULT_TOKEN_NAME,
        seedUtxo: walletSeedUtxo,
        datum: vaultWalletDatum(vault, INITIAL_VAULT_STATE),
        admin: { kind: "key", hash: vault.deployment.ownerKeyHash },
        registerScripts: vault.spenderScripts,
        networkId: vault.deployment.networkId,
      }),
    ),
    output({
      address: vault.deployment.agentAddress,
      value: { lovelace: BigInt(agentFloatLovelace) },
    }),
  ];
}

export function depositParts(
  vault: DerivedVault,
  walletUtxo: UTxO,
  state: VaultDatumState,
  lovelace: number | bigint,
): PartEntry[] {
  return withReferenceScripts(
    vault,
    walletDepositParts({
      script: vault.wallet.script,
      walletUtxo,
      datum: vaultWalletDatum(vault, state),
      deposit: [{ unit: "lovelace", quantity: lovelace.toString() }],
    }),
  );
}

export type AgentPayPlan = {
  parts: PartEntry[];
  /** The state the wallet output will hold after this payment. */
  nextState: VaultDatumState;
  /** Lovelace sent to the treasury (0 when no settlement is needed). */
  settled: bigint;
  /** The wallet's net outflow, which the period budget counts. */
  txSpend: bigint;
};

/**
 * The agent's `Spend`: one payout, the protocol-fee state transition, the
 * period-limit transition and, when needed, a treasury output tagged with the
 * vault's hash that settles the accrued fee. `validFrom`/`validUntil` must be
 * slot starts inside one period (see `buildAgentPay`). The agent contributes no
 * regular input or output: the vault pays `networkFee`.
 */
export function agentPayParts(args: {
  vault: DerivedVault;
  walletUtxo: UTxO;
  settingsUtxo: UTxO;
  state: VaultDatumState;
  recipient: string;
  lovelace: number | bigint;
  /**
   * The transaction's network fee, paid by the vault: the wallet continuation
   * is input - payout - settlement - fee, so the fee is part of the outflow
   * the period budget and the protocol fee count.
   */
  networkFee: number | bigint;
  validFrom: number;
  validUntil: number;
  /**
   * TEST ONLY (adversarial e2e); never set by the CLI or the dApp. With
   * `skipSettlement` the spend is built as if no settlement were due, so it
   * must be rejected on-chain when one is.
   */
  testOnly?: { skipSettlement?: boolean };
}): AgentPayPlan {
  const { vault, walletUtxo, settingsUtxo, state, recipient } = args;
  const policy = vault.deployment.policy;
  const payout = BigInt(args.lovelace);
  if (payout <= 0n) throw new VaultPreCheckError("lovelace must be positive");

  const networkFee = BigInt(args.networkFee);
  if (networkFee < 0n) throw new VaultPreCheckError("networkFee must be non-negative");

  // The fee leaves the vault too, so the protocol fee is charged on it as well.
  const base = payout + networkFee;
  const accrued = BigInt(state.accrued);
  const settle =
    !args.testOnly?.skipSettlement &&
    needsSettlement({
      accrued,
      payout: base,
      feeBps: policy.feeBps,
      maxAccrued: BigInt(policy.maxAccrued),
    });
  const settled = settle
    ? settlementAmount({ accrued, payout: base, feeBps: policy.feeBps })
    : 0n;
  const txSpend = base + settled;
  const newAccrued = nextAccrued({
    accrued,
    outflow: txSpend,
    paid: settled,
    feeBps: policy.feeBps,
  });
  const period = nextPeriodState(state, args.validFrom, policy.intervalMs, Number(txSpend));
  const nextState: VaultDatumState = {
    period: period.period,
    accSpend: period.accSpend,
    accrued: Number(newAccrued),
  };

  const walletLovelace = BigInt(
    walletUtxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0",
  );
  const remaining = walletLovelace - txSpend;
  if (remaining < 0n) throw new VaultPreCheckError("The vault does not hold enough lovelace for this payment");
  const changeAmount: Asset[] = walletUtxo.output.amount.map((a) =>
    a.unit === "lovelace" ? { unit: "lovelace", quantity: remaining.toString() } : a,
  );

  const parts: PartEntry[] = withReferenceScripts(vault, [
    walletSpendParts({
      script: vault.wallet.script,
      walletUtxo,
      settingsUtxo,
      datum: vaultWalletDatum(vault, nextState),
      payoutAddress: recipient,
      payoutAmount: [{ unit: "lovelace", quantity: payout.toString() }],
      changeAmount,
      signers: [vault.agentKeyHash],
      spenderScripts: vault.spenderScripts,
      validFrom: args.validFrom,
      validUntil: args.validUntil,
    }),
    settle &&
      output({
        address: vault.deployment.treasuryAddress,
        value: { lovelace: settled },
        // The tag: the raw bytes of this vault's wallet script hash.
        datum: { type: "inline", data: vault.wallet.hash },
      }),
  ]);
  return { parts, nextState, settled, txSpend };
}

/** Owner: propose replacing the Settings members with `[ownerKeyHash]`. */
export function proposeRevokeParts(args: {
  vault: DerivedVault;
  settingsUtxo: UTxO;
  settings: SettingsConfigState;
  validFrom: number;
  ttlMs?: number;
}): PartEntry[] {
  const { vault } = args;
  return proposeParts({
    script: vault.settings.script,
    settingsUtxo: args.settingsUtxo,
    datum: settingsDatumOf(args.settings),
    newValue: walletConfigToData({ members: [vault.deployment.ownerKeyHash], threshold: 1 }),
    validFrom: args.validFrom,
    proposeAuth: { kind: "key", hash: vault.deployment.ownerKeyHash },
    applyDelay: vault.deployment.applyDelay,
    ttlMs: args.ttlMs ?? PROPOSE_TTL_MS,
  });
}

export function applyRevokeParts(args: {
  vault: DerivedVault;
  settingsUtxo: UTxO;
  settings: SettingsConfigState;
  validFrom: number;
}): PartEntry[] {
  return applyParts({
    script: args.vault.settings.script,
    settingsUtxo: args.settingsUtxo,
    datum: settingsDatumOf(args.settings),
    validFrom: args.validFrom,
    applyAuth: { kind: "key", hash: args.vault.deployment.ownerKeyHash },
  });
}

/** Owner kill switch: burn the NFT, unregister the four spenders, funds to the payer. */
export function closeVaultParts(
  vault: DerivedVault,
  walletUtxo: UTxO,
  refUtxos: UTxO[] = [],
): PartEntry[] {
  // Close carries its scripts inline: it spends the reference-script outputs
  // back to the owner, so it cannot also read them.
  return [
    walletCloseParts({
      script: vault.wallet.script,
      walletTokenName: VAULT_TOKEN_NAME,
      walletUtxo,
      admin: { kind: "key", hash: vault.deployment.ownerKeyHash },
      deregisterScripts: vault.spenderScripts,
    }),
    refUtxos.map((utxo) =>
      spend.native({ utxo, script: referenceScriptsNativeScript(vault.deployment.ownerKeyHash) }),
    ),
  ];
}

// ---------------------------------------------------------------------------
// Chain access
// ---------------------------------------------------------------------------

/**
 * The chain's "now": the latest block's time (POSIX ms). Validity ranges built
 * from it never start ahead of the slot the node checks them against.
 */
export async function chainTime(fetcher: IFetcher): Promise<number> {
  const block = await fetcher.get("blocks/latest");
  return Number(block.time) * 1000;
}

/**
 * Yaci's address endpoint returns an inline datum re-encoded and with a
 * `data_hash` of the original encoding, so Mesh refuses the pair ("dataHash is
 * not the hash of its plutusData"). An inline datum needs no hash: drop it.
 */
function withoutDataHash(utxo: UTxO | undefined): UTxO | undefined {
  if (!utxo?.output.plutusData || !utxo.output.dataHash) return utxo;
  return { ...utxo, output: { ...utxo.output, dataHash: undefined } };
}

/** The vault's wallet UTxO (the one holding the NFT), or undefined. */
export async function findWalletUtxo(
  fetcher: IFetcher,
  vault: DerivedVault,
): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(vault.wallet.address, vault.wallet.unit);
  return withoutDataHash(utxos.find((u) => u.output.plutusData !== undefined));
}

/** The vault's Settings UTxO, or undefined. */
export async function findSettingsUtxo(
  fetcher: IFetcher,
  vault: DerivedVault,
): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(
    vault.settings.address,
    vault.settings.hash + SETTINGS_TOKEN_NAME,
  );
  return withoutDataHash(utxos.find((u) => u.output.plutusData !== undefined));
}

async function requireUtxos(provider: VaultProvider, vault: DerivedVault) {
  const [walletUtxo, settingsUtxo] = await Promise.all([
    findWalletUtxo(provider, vault),
    findSettingsUtxo(provider, vault),
  ]);
  if (!walletUtxo) throw new Error(`Vault not found on chain at ${vault.wallet.address}`);
  if (!settingsUtxo) throw new Error(`Settings not found on chain at ${vault.settings.address}`);
  return { walletUtxo, settingsUtxo };
}

/**
 * The reference-script UTxOs the deployment names that still exist on chain,
 * or undefined unless all five do (then transactions carry scripts inline).
 */
async function liveReferenceUtxos(
  fetcher: IFetcher,
  deployment: VaultDeployment,
): Promise<UTxO[] | undefined> {
  const refs = deployment.referenceScripts;
  if (!refs) return undefined;
  const found: UTxO[] = [];
  for (const name of SCRIPT_NAMES) {
    const { txHash, outputIndex } = refs[name];
    try {
      const u = (await fetcher.fetchUTxOs(txHash)).find((x) => x.input.outputIndex === outputIndex);
      if (!u) return undefined;
      found.push(u);
    } catch {
      return undefined;
    }
  }
  return found;
}

/** `deployment` without `referenceScripts` when they are gone from the chain. */
async function usableRefs(fetcher: IFetcher, deployment: VaultDeployment): Promise<VaultDeployment> {
  if (!deployment.referenceScripts) return deployment;
  if (await liveReferenceUtxos(fetcher, deployment)) return deployment;
  const { referenceScripts: _gone, ...rest } = deployment;
  return rest;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wait until the provider lists the vault's wallet UTxO as an output of
 * `txHash`. Providers index transactions at different speeds: a build that
 * reads the vault right after a submit can otherwise see the previous state
 * (or none). Use it after every transaction that creates the vault UTxO
 * (create, deposit, agent payment) before building the next one.
 */
export async function waitForVaultUtxo(
  fetcher: IFetcher,
  deployment: VaultDeployment,
  txHash: string,
  opts: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<UTxO> {
  const vault = deriveVault(deployment);
  const deadline = Date.now() + (opts.timeoutMs ?? 180_000);
  const interval = opts.intervalMs ?? 2_000;
  for (;;) {
    try {
      const utxo = await findWalletUtxo(fetcher, vault);
      if (utxo?.input.txHash === txHash) return utxo;
    } catch {
      // not indexed yet
    }
    if (Date.now() >= deadline) {
      throw new Error(`The vault UTxO of tx ${txHash} did not show up in time`);
    }
    await sleep(interval);
  }
}

export type VaultState = {
  walletUtxo: UTxO;
  settingsUtxo: UTxO;
  /** Lovelace the vault holds. */
  balance: bigint;
  /** End (POSIX ms) of the period `now` falls in. */
  periodEnd: number;
  /** Spent in that period (0 if the last spend was in an earlier one). */
  periodSpent: bigint;
  periodRemaining: bigint;
  /** Unpaid protocol fee. */
  accrued: bigint;
  /** Current signer set of the vault (the agent, or the owner once revoked). */
  members: string[];
  /** A pending Settings proposal (a revocation in flight), if any. */
  pending: SettingsConfigState["pending"];
  /** Whether the agent is still a member. */
  agentActive: boolean;
  raw: VaultDatumState;
};

/** Read the vault's balance, period budget, accrued fee and members. */
export async function readVaultState(
  fetcher: VaultProvider,
  deployment: VaultDeployment,
  now?: number,
): Promise<VaultState> {
  const vault = deriveVault(deployment);
  const { walletUtxo, settingsUtxo } = await requireUtxos(fetcher, vault);
  const raw = decodeVaultDatum(vault, walletUtxo.output.plutusData!);
  const config = decodeSettingsDatum(settingsUtxo.output.plutusData!);
  const t = now ?? (await chainTime(fetcher));
  const end = periodEnd(t, deployment.policy.intervalMs);
  const spent = BigInt(raw.period === end ? raw.accSpend : 0);
  const budget = BigInt(deployment.policy.budgetLovelace);
  return {
    walletUtxo,
    settingsUtxo,
    balance: BigInt(
      walletUtxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0",
    ),
    periodEnd: end,
    periodSpent: spent,
    periodRemaining: budget > spent ? budget - spent : 0n,
    accrued: BigInt(raw.accrued),
    members: config.members,
    pending: config.pending,
    agentActive: config.members.includes(vault.agentKeyHash),
    raw,
  };
}

// ---------------------------------------------------------------------------
// Builders: return built, UNSIGNED transactions
// (`await built.sign(); await built.submit()`; wait for confirmation between
// dependent transactions)
// ---------------------------------------------------------------------------

const builderOf = (input: VaultTxInput) =>
  new TxBuilder({ network: input.network, provider: input.provider });

const networkIdOf = (network: NetworkInput): 0 | 1 =>
  networkConfig(network).networkId === 1 ? 1 : 0;

export type CreateVaultArgs = {
  /** Bech32 address of the agent's wallet: its change address. */
  agentAddress: string;
  policy: VaultPolicy;
  /** Where protocol fees go; see `DEFAULT_TREASURY_ADDRESS`. */
  treasuryAddress: string;
  /** Minimum ms between proposing a Settings change and applying it. */
  applyDelay?: number;
  /** ADA the agent gets for fees and collateral (default `AGENT_FLOAT_LOVELACE`). */
  agentFloatLovelace?: number;
};

/**
 * Create step 1 (owner): launch the vault's Settings instance with
 * `members: [agent], threshold: 1`, spending the owner's first UTxO as its
 * one-shot seed. Wait for it to confirm, then run step 2.
 */
export async function buildCreateVaultSettings(
  input: VaultTxInput,
  args: Pick<CreateVaultArgs, "agentAddress" | "applyDelay">,
): Promise<{ built: BuiltTx; settingsSeed: TxRef }> {
  const builder = builderOf(input);
  const { utxos, changeAddress } = await builder.readPayer(input.wallet);
  const seed = utxos[0];
  if (!seed) throw new Error("No UTxOs found in the owner's wallet");
  const settingsSeed = { txHash: seed.txHash, outputIndex: seed.outputIndex };
  const parts = launchSettingsParts({
    deployment: {
      settingsSeed,
      ownerKeyHash: keyHashOf(changeAddress),
      applyDelay: args.applyDelay ?? 0,
      networkId: networkIdOf(input.network),
    },
    agentKeyHash: keyHashOf(args.agentAddress),
    seedUtxo: toMeshUtxo(seed),
  });
  return { built: await builder.build(parts, { payer: input.wallet }), settingsSeed };
}

/**
 * Create step 2 (owner), after step 1 has confirmed: mint the vault NFT
 * (spending another owner UTxO as the wallet seed), register the four
 * spenders and send the agent its float. The returned deployment is what to
 * persist. The vault holds only the minimum ADA; fund it with `buildDeposit`.
 */
export async function buildCreateVaultWallet(
  input: VaultTxInput,
  args: CreateVaultArgs & { settingsSeed: TxRef },
): Promise<{ built: BuiltTx; deployment: VaultDeployment }> {
  const builder = builderOf(input);
  const { utxos, changeAddress } = await builder.readPayer(input.wallet);
  const seed = utxos[0];
  if (!seed) throw new Error("No UTxOs found in the owner's wallet");
  const deployment: VaultDeployment = {
    settingsSeed: args.settingsSeed,
    walletSeed: { txHash: seed.txHash, outputIndex: seed.outputIndex },
    ownerKeyHash: keyHashOf(changeAddress),
    agentAddress: args.agentAddress,
    policy: args.policy,
    treasuryAddress: args.treasuryAddress,
    networkId: networkIdOf(input.network),
    applyDelay: args.applyDelay ?? 0,
  };
  const vault = deriveVault(deployment);
  const parts = mintVaultParts(vault, toMeshUtxo(seed), args.agentFloatLovelace);
  return { built: await builder.build(parts, { payer: input.wallet }), deployment };
}

/** Fund the vault: anyone may deposit (the vault has no depositor scripts). */
export async function buildDeposit(
  input: VaultTxInput,
  deployment: VaultDeployment,
  lovelace: number | bigint,
): Promise<BuiltTx> {
  const vault = deriveVault(await usableRefs(input.provider, deployment));
  const walletUtxo = await findWalletUtxo(input.provider, vault);
  if (!walletUtxo) throw new Error(`Vault not found on chain at ${vault.wallet.address}`);
  const state = decodeVaultDatum(vault, walletUtxo.output.plutusData!);
  return builderOf(input).build(depositParts(vault, walletUtxo, state, lovelace), {
    payer: input.wallet,
  });
}

/**
 * The agent pays `lovelace` to `recipient` (the wallet is the agent's). The
 * validity range starts at the current slot and ends inside the current
 * period. Rule violations are not pre-checked: the builder's script
 * evaluation rejects them, which is also how the chain would.
 *
 * The agent contributes no regular inputs and gets no output (an agent-owned
 * output would have to be on the allow list): the vault pays the network fee,
 * and the agent only puts up collateral and signs. Mesh would balance with a
 * change output, so the fee is fixed: the build is repeated with the fee the
 * ledger demands (`FEE_TOO_LOW` reports it) until inputs == outputs + fee.
 */
export async function buildAgentPay(
  input: VaultTxInput,
  deployment: VaultDeployment,
  recipient: string,
  lovelace: number | bigint,
  now?: number,
): Promise<{ built: BuiltTx } & Pick<AgentPayPlan, "nextState" | "settled" | "txSpend">> {
  const vault = deriveVault(await usableRefs(input.provider, deployment));
  const { walletUtxo, settingsUtxo } = await requireUtxos(input.provider, vault);
  const builder = builderOf(input);
  const state = decodeVaultDatum(vault, walletUtxo.output.plutusData!);

  const t = now ?? (await chainTime(input.provider));
  const validFrom = slotStart(builder, t);
  const end = periodEnd(validFrom, deployment.policy.intervalMs);
  const validUntil = slotStart(builder, Math.min(validFrom + AGENT_PAY_TTL_MS, end));
  if (validUntil <= validFrom) {
    throw new VaultPreCheckError("Too close to the end of the budget period; retry after it rolls over");
  }

  // Start low: the first build fails with FEE_TOO_LOW (after evaluating the
  // scripts, so rule violations surface as script failures right here) and
  // names the minimum. The fee shifts the continuation and the states, which
  // can nudge the size, so repeat until it sticks.
  let fee = 1n;
  for (let attempt = 0; attempt < 6; attempt++) {
    const plan = agentPayParts({
      vault,
      walletUtxo,
      settingsUtxo,
      state,
      recipient,
      lovelace,
      networkFee: fee,
      validFrom,
      validUntil,
    });
    try {
      const built = await builder.build(plan.parts, { payer: input.wallet, fee });
      return { built, nextState: plan.nextState, settled: plan.settled, txSpend: plan.txSpend };
    } catch (error) {
      if (!TxBuildError.is(error, "FEE_TOO_LOW")) throw error;
      const minFee = BigInt((error.details as { minFee: bigint | number | string }).minFee);
      if (minFee <= fee) throw error;
      fee = minFee;
    }
  }
  throw new VaultPreCheckError("Could not settle the network fee of the agent payment");
}

/**
 * Revoke, step 1 (owner): propose replacing the members with the owner's key.
 * Returns the earliest time (POSIX ms) the proposal can be applied.
 */
export async function buildRevokeAgent(
  input: VaultTxInput,
  deployment: VaultDeployment,
  now?: number,
): Promise<{ built: BuiltTx; applyAfter: number }> {
  const vault = deriveVault(deployment);
  const { settingsUtxo } = await requireUtxos(input.provider, vault);
  const validFrom = now ?? (await chainTime(input.provider));
  const parts = proposeRevokeParts({
    vault,
    settingsUtxo,
    settings: decodeSettingsDatum(settingsUtxo.output.plutusData!),
    validFrom,
  });
  const timing = proposalTiming({
    validFrom,
    applyDelay: deployment.applyDelay,
    ttlMs: PROPOSE_TTL_MS,
  });
  return {
    built: await builderOf(input).build(parts, { payer: input.wallet }),
    applyAfter: timing.nextApply,
  };
}

/** Revoke, step 2 (owner): apply the proposal once `applyAfter` has passed. */
export async function buildApplyRevoke(
  input: VaultTxInput,
  deployment: VaultDeployment,
  now?: number,
): Promise<BuiltTx> {
  const vault = deriveVault(deployment);
  const { settingsUtxo } = await requireUtxos(input.provider, vault);
  const parts = applyRevokeParts({
    vault,
    settingsUtxo,
    settings: decodeSettingsDatum(settingsUtxo.output.plutusData!),
    validFrom: now ?? (await chainTime(input.provider)),
  });
  return builderOf(input).build(parts, { payer: input.wallet });
}

/** Close (owner, immediate): burn the NFT, unregister the spenders, funds and the reference-script deposit to the owner. */
export async function buildClose(
  input: VaultTxInput,
  deployment: VaultDeployment,
): Promise<BuiltTx> {
  const vault = deriveVault(deployment);
  const walletUtxo = await findWalletUtxo(input.provider, vault);
  if (!walletUtxo) throw new Error(`Vault not found on chain at ${vault.wallet.address}`);
  const refUtxos = (await liveReferenceUtxos(input.provider, deployment)) ?? [];
  return builderOf(input).build(closeVaultParts(vault, walletUtxo, refUtxos), {
    payer: input.wallet,
  });
}

/**
 * Create a whole vault: Settings launch, then the wallet mint, then the
 * initial funding. `submit` signs, submits and WAITS for confirmation of each
 * built transaction (the next one reads its outputs); it returns the tx hash.
 * Before returning, the vault UTxO of the last transaction is confirmed to be
 * visible through the provider (`waitForVaultUtxo`).
 */
export async function createVault(
  input: VaultTxInput,
  args: CreateVaultArgs & { fundLovelace: number },
  submit: (built: BuiltTx, step: "settings" | "mint" | "fund") => Promise<string>,
  /** Called once the vault exists (after the mint), before the funding tx: keep the deployment so a failed funding step leaves a vault that can still be funded or closed. */
  onVaultCreated?: (deployment: VaultDeployment) => void,
): Promise<VaultDeployment> {
  const first = await buildCreateVaultSettings(input, args);
  await submit(first.built, "settings");
  const second = await buildCreateVaultWallet(input, { ...args, settingsSeed: first.settingsSeed });
  const mintTx = await submit(second.built, "mint");
  onVaultCreated?.(second.deployment);
  await waitForVaultUtxo(input.provider, second.deployment, mintTx);
  const fund = await buildDeposit(input, second.deployment, args.fundLovelace);
  const fundTx = await submit(fund, "fund");
  await waitForVaultUtxo(input.provider, second.deployment, fundTx);
  return second.deployment;
}

/**
 * Owner: publish the vault's five scripts as reference scripts (one
 * transaction each, at `referenceScriptsAddress`) and return the deployment
 * with `referenceScripts` set. Later transactions then carry hashes instead of
 * the scripts and cost a fraction of the fee. The owner pays the min-ADA of
 * every output and it stays locked. Existing vaults keep working: the script
 * hashes do not change. `submit` signs, submits and waits (as in `createVault`).
 */
export async function publishReferenceScripts(
  input: VaultTxInput,
  deployment: VaultDeployment,
  submit: (built: BuiltTx, name: ScriptName) => Promise<string>,
): Promise<VaultDeployment> {
  const vault = deriveVault(deployment);
  const address = referenceScriptsAddress(deployment.ownerKeyHash, deployment.networkId);
  const refs: Partial<ReferenceScripts> = {};
  for (const name of SCRIPT_NAMES) {
    const built = await builderOf(input).build(publishScriptParts(vault, name), {
      payer: input.wallet,
    });
    const txHash = await submit(built, name);
    const outputs = await waitForRefOutput(input.provider, txHash, address);
    refs[name] = { txHash, outputIndex: outputs.input.outputIndex };
  }
  return { ...deployment, referenceScripts: refs as ReferenceScripts };
}

async function waitForRefOutput(fetcher: IFetcher, txHash: string, address: string): Promise<UTxO> {
  const deadline = Date.now() + 180_000;
  for (;;) {
    try {
      const found = (await fetcher.fetchUTxOs(txHash)).find((u) => u.output.address === address);
      if (found) return found;
    } catch {
      // not indexed yet
    }
    if (Date.now() >= deadline) throw new Error(`Reference script output of ${txHash} not found`);
    await sleep(2_000);
  }
}
