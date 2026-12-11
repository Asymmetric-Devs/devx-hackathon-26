import {
  applyParamsToScript,
  type Asset,
  type BuiltTx,
  type Data,
  deserializeAddress,
  deserializeDatum,
  mConStr0,
  mConStr1,
  mConStr2,
  mint,
  networkConfig,
  type NetworkInput,
  output,
  type PartEntry,
  type PlutusScript,
  pubKeyAddress,
  referenceInput,
  resolveScriptHash,
  scriptAddress,
  serializeAddressObj,
  serializePlutusScript,
  spend,
  toMeshUtxo,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
} from "@meshsdk/core";
import {
  authorizationParts,
  type Credential,
  credentialToData,
  option,
  type ScriptAuthorizer,
  slotStart,
  sortVestingBundle,
  type VestedAsset,
  vestedAssetToData,
  vestedQuantity as clVestedQuantity,
} from "@contracts-library/meshjs";
import { blake2b } from "@noble/hashes/blake2b";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";

import { getBundledValidators, LANGUAGE_VERSION } from "./blueprint.js";
import {
  chainTime,
  type ChainClient,
  constrIndex,
  decodeCredential,
  decodeSettings,
  findSettingsUtxo,
  type PlutusJson,
  type SettingsRef,
  type StreamProtocolParams,
} from "./settings.js";

export const DEFAULT_MIN_UTXO_LOVELACE = 1_500_000n;
export const BPS_DENOMINATOR = 10_000n;
export const DEFAULT_CLAIM_TTL_MS = 180_000;
export const DEFAULT_CANCEL_TTL_MS = 120_000;

export type SeedUtxo = {
  txHash: string;
  outputIndex: number;
};

export type StreamDatum = {
  streamId: string;
  employer: Credential;
  beneficiary: Credential;
  vesting: VestedAsset[];
  startTime: number;
  cliffTime: number;
  endTime: number;
  recoveryTime: number;
  cancellable: boolean;
};

export type OpenStreamSpec = {
  employer: Credential;
  beneficiary: Credential;
  vesting: VestedAsset[];
  startTime: number;
  cliffTime: number;
  endTime: number;
  recoveryTime: number;
  cancellable: boolean;
  /** Optional explicit seed UTxO; defaults to picking a distinct wallet UTxO. */
  seedUtxo?: UTxO;
  /** Optional stake credential hash to attach to the stream vault output. */
  vaultStakeCredentialHash?: string;
};

export type StreamSnapshot = {
  streamId: string;
  totalLovelace: bigint;
  currentLovelace: bigint;
  vestedLovelace: bigint;
  withdrawnLovelace: bigint;
  claimableLovelace: bigint;
  unvestedLovelace: bigint;
  progressPct: number;
  ratePerSecondLovelace: bigint;
  isBeforeCliff: boolean;
  isComplete: boolean;
};

export type ActiveStream = {
  utxo: UTxO;
  datum: StreamDatum;
};

export function addressToCredential(bech32: string): Credential {
  const { pubKeyHash, scriptHash } = deserializeAddress(bech32);
  if (scriptHash) return { kind: "script", hash: scriptHash };
  if (pubKeyHash) return { kind: "key", hash: pubKeyHash };
  throw new Error(`Cannot decode payment credential from address: ${bech32}`);
}

export function credentialToAddress(
  cred: Credential,
  networkId: 0 | 1 = 0,
): string {
  const obj =
    cred.kind === "script" ? scriptAddress(cred.hash) : pubKeyAddress(cred.hash);
  return serializeAddressObj(obj, networkId);
}

/**
 * Deterministic 32-byte stream identity matching Aiken's `compute_stream_id`:
 * `blake2b_256(txHash[32] || uint32BE(outputIndex)[4])`.
 */
export function computeStreamId(seedUtxo: SeedUtxo): string {
  if (!/^[0-9a-fA-F]{64}$/.test(seedUtxo.txHash)) {
    throw new Error(`Invalid seed txHash: ${seedUtxo.txHash}`);
  }
  if (!Number.isInteger(seedUtxo.outputIndex) || seedUtxo.outputIndex < 0) {
    throw new Error(`Invalid seed outputIndex: ${seedUtxo.outputIndex}`);
  }
  const txBytes = hexToBytes(seedUtxo.txHash);
  const preimage = new Uint8Array(36);
  preimage.set(txBytes, 0);
  new DataView(preimage.buffer).setUint32(32, seedUtxo.outputIndex, false);
  return bytesToHex(blake2b(preimage, { dkLen: 32 }));
}

export function computeProtocolFee(
  vesting: VestedAsset[],
  feeBps: number,
  minFeeLovelace: bigint,
): bigint {
  if (feeBps === 0) return 0n;
  const adaAsset = vesting.find((a) => a.policyId === "" && a.assetName === "");
  const adaTotal = adaAsset?.total ?? 0n;
  const pctFee = (adaTotal * BigInt(feeBps)) / BPS_DENOMINATOR;
  return pctFee > minFeeLovelace ? pctFee : minFeeLovelace;
}

export function vestedQuantity(
  total: bigint,
  startTime: number,
  endTime: number,
  now: number,
): bigint {
  return clVestedQuantity(total, startTime, endTime, now);
}

export function computeRemainingBundle(
  datum: StreamDatum,
  atTime: number,
): VestedAsset[] {
  return datum.vesting.map((a) => ({
    policyId: a.policyId,
    assetName: a.assetName,
    total: a.total - vestedQuantity(a.total, datum.startTime, datum.endTime, atTime),
  }));
}

export function computeCancelOwedBundle(
  datum: StreamDatum,
  utxoAssets: Asset[],
  cancelTime: number,
): VestedAsset[] {
  if (cancelTime < datum.cliffTime) return [];
  const currentMap = new Map<string, bigint>();
  for (const a of utxoAssets) {
    const key = a.unit === "lovelace" ? ":" : `${a.unit.slice(0, 56)}:${a.unit.slice(56)}`;
    currentMap.set(key.toLowerCase(), (currentMap.get(key.toLowerCase()) ?? 0n) + BigInt(a.quantity));
  }
  const owedList: VestedAsset[] = [];
  for (const a of datum.vesting) {
    const key = `${a.policyId}:${a.assetName}`.toLowerCase();
    const current = currentMap.get(key) ?? 0n;
    const unvested = a.total - vestedQuantity(a.total, datum.startTime, datum.endTime, cancelTime);
    const owed = current > unvested ? current - unvested : 0n;
    if (owed > 0n) {
      owedList.push({ policyId: a.policyId, assetName: a.assetName, total: owed });
    }
  }
  return owedList;
}

export function computeStreamSnapshot(
  datum: StreamDatum,
  utxoAssets: Asset[],
  nowMs: number,
): StreamSnapshot {
  const adaAsset = datum.vesting.find((a) => a.policyId === "" && a.assetName === "");
  const totalLovelace = adaAsset?.total ?? 0n;
  const currentLovelace = BigInt(
    utxoAssets.find((a) => a.unit === "lovelace")?.quantity ?? "0",
  );
  const vestedLovelace = vestedQuantity(
    totalLovelace,
    datum.startTime,
    datum.endTime,
    nowMs,
  );
  const unvestedLovelace = totalLovelace > vestedLovelace ? totalLovelace - vestedLovelace : 0n;
  const withdrawnLovelace = totalLovelace > currentLovelace ? totalLovelace - currentLovelace : 0n;
  const isBeforeCliff = nowMs < datum.cliffTime;
  const claimableLovelace = isBeforeCliff
    ? 0n
    : currentLovelace > unvestedLovelace
      ? currentLovelace - unvestedLovelace
      : 0n;
  const durationMs = Math.max(1, datum.endTime - datum.startTime);
  const elapsedMs = Math.max(0, Math.min(durationMs, nowMs - datum.startTime));
  const progressPct = (elapsedMs / durationMs) * 100;
  const durationSec = BigInt(Math.max(1, Math.floor(durationMs / 1000)));
  const ratePerSecondLovelace = totalLovelace / durationSec;

  return {
    streamId: datum.streamId,
    totalLovelace,
    currentLovelace,
    vestedLovelace,
    withdrawnLovelace,
    claimableLovelace,
    unvestedLovelace,
    progressPct,
    ratePerSecondLovelace,
    isBeforeCliff,
    isComplete: nowMs >= datum.endTime,
  };
}

// -----------------------------------------------------------------------------
// Datum & Redeemer Codecs
// -----------------------------------------------------------------------------

export function streamDatumToData(d: StreamDatum): Data {
  const sorted = sortVestingBundle(d.vesting);
  return mConStr0([
    d.streamId,
    credentialToData(d.employer),
    credentialToData(d.beneficiary),
    sorted.map(vestedAssetToData),
    d.startTime,
    d.cliffTime,
    d.endTime,
    d.recoveryTime,
    d.cancellable ? mConStr1([]) : mConStr0([]),
  ]);
}

export function decodeStreamDatum(datumCbor: string): StreamDatum {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  const fields = constrIndex(json) === 0 ? json.fields : undefined;
  if (!fields || fields.length !== 9) {
    throw new Error("Invalid StreamDatum CBOR");
  }
  const streamId = fields[0]?.bytes;
  if (typeof streamId !== "string") throw new Error("Invalid StreamDatum.stream_id");

  const rawVesting = fields[3] as unknown as { list?: PlutusJson[] };
  const listItems = Array.isArray(rawVesting?.list) ? rawVesting.list : [];
  const vesting: VestedAsset[] = listItems.map((item) => {
    const vf = item.fields;
    if (!vf || vf.length !== 3 || typeof vf[0]?.bytes !== "string" || typeof vf[1]?.bytes !== "string" || vf[2]?.int === undefined) {
      throw new Error("Invalid VestedAsset entry");
    }
    return {
      policyId: vf[0].bytes,
      assetName: vf[1].bytes,
      total: BigInt(vf[2].int),
    };
  });

  const cancelIdx = constrIndex(fields[8]);
  if (cancelIdx !== 0 && cancelIdx !== 1) {
    throw new Error("Invalid StreamDatum.cancellable");
  }

  return {
    streamId,
    employer: decodeCredential(fields[1]),
    beneficiary: decodeCredential(fields[2]),
    vesting,
    startTime: Number(fields[4]?.int),
    cliffTime: Number(fields[5]?.int),
    endTime: Number(fields[6]?.int),
    recoveryTime: Number(fields[7]?.int),
    cancellable: cancelIdx === 1,
  };
}

export function feeReceiptData(streamId: string): Data {
  return mConStr0([streamId]);
}

export function cancelPayoutReceiptData(streamId: string): Data {
  return mConStr0([streamId]);
}

export type OpenEntryIndices = {
  seedUtxo: SeedUtxo;
  streamOutIx: number;
  feeOutIx: number | null;
};

export function openStreamsRedeemer(entries: OpenEntryIndices[]): Data {
  return mConStr0([
    entries.map((e) =>
      mConStr0([
        mConStr0([e.seedUtxo.txHash, e.seedUtxo.outputIndex]),
        e.streamOutIx,
        option(e.feeOutIx, (ix) => ix),
      ]),
    ),
  ]);
}

export function closeStreamsRedeemer(): Data {
  return mConStr1([]);
}

export function claimRedeemer(contOutIx: number | null): Data {
  return mConStr0([option(contOutIx, (ix) => ix)]);
}

export function cancelEarlyRedeemer(payoutOutIx: number | null): Data {
  return mConStr1([option(payoutOutIx, (ix) => ix)]);
}

export function recoverRedeemer(): Data {
  return mConStr2([]);
}

// -----------------------------------------------------------------------------
// Parameterized Script Derivation
// -----------------------------------------------------------------------------

export function streamVaultScript(settings: SettingsRef): PlutusScript {
  const { streamVaultMint } = getBundledValidators();
  return {
    code: applyParamsToScript(
      streamVaultMint,
      [settings.policyId, settings.tokenName],
      "Mesh",
    ),
    version: LANGUAGE_VERSION,
  };
}

export function streamVaultPolicyId(settings: SettingsRef): string {
  const script = streamVaultScript(settings);
  return resolveScriptHash(script.code, script.version);
}

export function streamVaultAddress(
  settings: SettingsRef,
  networkId: 0 | 1 = 0,
): string {
  return serializePlutusScript(streamVaultScript(settings), undefined, networkId)
    .address;
}

// -----------------------------------------------------------------------------
// Composable MeshJS v2 TxBuilder Parts
// -----------------------------------------------------------------------------

function assetUnit(policyId: string, assetName: string): string {
  return policyId === "" ? "lovelace" : policyId + assetName;
}

function bundleToAssets(
  bundle: VestedAsset[],
  minLovelace: bigint,
  extraUnits: Record<string, bigint> = {},
): Asset[] {
  const assets: Asset[] = [];
  let hasAda = false;
  for (const a of bundle) {
    const unit = assetUnit(a.policyId, a.assetName);
    if (unit === "lovelace") {
      hasAda = true;
      const qty = a.total < minLovelace ? minLovelace : a.total;
      if (qty > 0n) assets.push({ unit, quantity: qty.toString() });
    } else if (a.total > 0n) {
      assets.push({ unit, quantity: a.total.toString() });
    }
  }
  if (!hasAda && minLovelace > 0n) {
    assets.unshift({ unit: "lovelace", quantity: minLovelace.toString() });
  }
  for (const [unit, qty] of Object.entries(extraUnits)) {
    if (qty > 0n) assets.push({ unit, quantity: qty.toString() });
  }
  return assets;
}

export function assertValidStreamSchedule(
  startTime: number,
  cliffTime: number,
  endTime: number,
  recoveryTime: number,
): void {
  if (
    !(
      startTime < endTime &&
      startTime <= cliffTime &&
      cliffTime <= endTime &&
      endTime < recoveryTime
    )
  ) {
    throw new Error(
      "Invalid stream schedule: require startTime < endTime, startTime <= cliffTime <= endTime, endTime < recoveryTime",
    );
  }
}

export function toPlutusScriptInput(
  script: PlutusScript,
  refUtxo?: UTxO,
): PlutusScript | { reference: UTxO; scriptHash: string; version: typeof LANGUAGE_VERSION } {
  if (!refUtxo) return script;
  return {
    reference: refUtxo,
    scriptHash: resolveScriptHash(script.code, script.version),
    version: LANGUAGE_VERSION,
  };
}

export function publishReferenceScriptsParts(
  scripts: PlutusScript[],
  holderAddress: string,
): PartEntry[] {
  return scripts.map((s) =>
    output({
      address: holderAddress,
      value: {},
      scriptRef: s,
    }),
  );
}

export interface OpenStreamsPartsInput {
  settings: SettingsRef;
  settingsUtxo: UTxO;
  protocolParams: StreamProtocolParams;
  streams: Array<{
    seedUtxo: UTxO;
    spec: OpenStreamSpec;
    authorizer?: ScriptAuthorizer;
  }>;
  networkId?: 0 | 1;
  minUtxoLovelace?: bigint;
  streamVaultRefUtxo?: UTxO;
}

export function openStreamsParts(input: OpenStreamsPartsInput): PartEntry[] {
  if (input.streams.length === 0) {
    throw new Error("At least one stream is required");
  }
  if (input.protocolParams.pauseProtocol) {
    throw new Error("Protocol is paused; opening new streams is disabled");
  }
  const networkId = input.networkId ?? 0;
  const minLovelace = input.minUtxoLovelace ?? DEFAULT_MIN_UTXO_LOVELACE;
  const script = streamVaultScript(input.settings);
  const scriptInput = toPlutusScriptInput(script, input.streamVaultRefUtxo);
  const policyId = resolveScriptHash(script.code, script.version);
  const treasuryAddr = credentialToAddress(
    input.protocolParams.treasuryCredential,
    networkId,
  );

  const mintAssets: Record<string, bigint> = {};
  const labeledEntries: Array<{
    seedUtxo: SeedUtxo;
    streamLabel: string;
    feeLabel: string | null;
  }> = [];
  const parts: PartEntry[] = [referenceInput({ utxo: input.settingsUtxo })];
  const seenEmployers = new Set<string>();

  input.streams.forEach((item, index) => {
    const { spec, seedUtxo, authorizer } = item;
    assertValidStreamSchedule(
      spec.startTime,
      spec.cliffTime,
      spec.endTime,
      spec.recoveryTime,
    );
    const sortedVesting = sortVestingBundle(spec.vesting);
    if (sortedVesting.length === 0 || sortedVesting.some((a) => a.total <= 0n)) {
      throw new Error("Stream vesting bundle must be non-empty with positive totals");
    }

    const seedRef: SeedUtxo = {
      txHash: seedUtxo.input.txHash,
      outputIndex: seedUtxo.input.outputIndex,
    };
    const streamId = computeStreamId(seedRef);
    const streamLabel = `stream_${index}`;
    const feeAmount = computeProtocolFee(
      sortedVesting,
      input.protocolParams.feeBps,
      input.protocolParams.minFeeLovelace,
    );
    const feeLabel = feeAmount > 0n ? `fee_${index}` : null;

    const datum: StreamDatum = {
      streamId,
      employer: spec.employer,
      beneficiary: spec.beneficiary,
      vesting: sortedVesting,
      startTime: spec.startTime,
      cliffTime: spec.cliffTime,
      endTime: spec.endTime,
      recoveryTime: spec.recoveryTime,
      cancellable: spec.cancellable,
    };

    const vaultAddr = serializeAddressObj(
      scriptAddress(policyId, spec.vaultStakeCredentialHash, false),
      networkId,
    );

    mintAssets[streamId] = 1n;
    labeledEntries.push({ seedUtxo: seedRef, streamLabel, feeLabel });

    parts.push(spend.pubKey({ utxo: seedUtxo }));
    const empKey = `${spec.employer.kind}:${spec.employer.hash}`;
    if (!seenEmployers.has(empKey)) {
      seenEmployers.add(empKey);
      parts.push(authorizationParts(spec.employer, authorizer));
    }

    parts.push(
      output({
        label: streamLabel,
        address: vaultAddr,
        value: bundleToAssets(sortedVesting, minLovelace, {
          [policyId + streamId]: 1n,
        }),
        datum: { type: "inline", data: streamDatumToData(datum) },
      }),
    );

    if (feeLabel !== null) {
      parts.push(
        output({
          label: feeLabel,
          address: treasuryAddr,
          value: {
            lovelace: feeAmount > minLovelace ? feeAmount : minLovelace,
          },
          datum: { type: "inline", data: feeReceiptData(streamId) },
        }),
      );
    }
  });

  parts.push(
    mint.plutus({
      script: scriptInput,
      redeemer: {
        data: (tx) =>
          openStreamsRedeemer(
            labeledEntries.map((e) => ({
              seedUtxo: e.seedUtxo,
              streamOutIx: tx.output(e.streamLabel),
              feeOutIx: e.feeLabel ? tx.output(e.feeLabel) : null,
            })),
          ),
      },
      assets: mintAssets,
    }),
  );

  return parts;
}

export interface ClaimStreamPartsInput {
  settings: SettingsRef;
  streamUtxo: UTxO;
  datum: StreamDatum;
  validFrom: number;
  authorizer?: ScriptAuthorizer;
  minUtxoLovelace?: bigint;
  streamVaultRefUtxo?: UTxO;
}

export function claimStreamParts(input: ClaimStreamPartsInput): PartEntry[] {
  const { datum, validFrom } = input;
  if (validFrom < datum.cliffTime) {
    throw new Error("Cannot claim before cliffTime");
  }
  const minLovelace = input.minUtxoLovelace ?? DEFAULT_MIN_UTXO_LOVELACE;
  const script = streamVaultScript(input.settings);
  const scriptInput = toPlutusScriptInput(script, input.streamVaultRefUtxo);
  const policyId = resolveScriptHash(script.code, script.version);
  const isFullClaim = validFrom >= datum.endTime;

  if (isFullClaim) {
    return [
      authorizationParts(datum.beneficiary, input.authorizer),
      validity({ from: validFrom }),
      spend.plutus({
        utxo: input.streamUtxo,
        script: scriptInput,
        redeemer: { data: claimRedeemer(null) },
      }),
      mint.plutus({
        script: scriptInput,
        redeemer: { data: closeStreamsRedeemer() },
        assets: { [datum.streamId]: -1n },
      }),
    ];
  }

  const remainder = computeRemainingBundle(datum, validFrom);
  const contLabel = "stream_cont";
  return [
    authorizationParts(datum.beneficiary, input.authorizer),
    validity({ from: validFrom }),
    spend.plutus({
      utxo: input.streamUtxo,
      script: scriptInput,
      redeemer: { data: (tx) => claimRedeemer(tx.output(contLabel)) },
    }),
    output({
      label: contLabel,
      address: input.streamUtxo.output.address,
      value: bundleToAssets(remainder, minLovelace, {
        [policyId + datum.streamId]: 1n,
      }),
      datum: { type: "inline", data: streamDatumToData(datum) },
    }),
  ];
}

export interface CancelEarlyPartsInput {
  settings: SettingsRef;
  streamUtxo: UTxO;
  datum: StreamDatum;
  validUntil: number;
  validFrom?: number;
  networkId?: 0 | 1;
  authorizer?: ScriptAuthorizer;
  minUtxoLovelace?: bigint;
  streamVaultRefUtxo?: UTxO;
}

export function cancelStreamEarlyParts(input: CancelEarlyPartsInput): PartEntry[] {
  const { datum, validUntil } = input;
  if (!datum.cancellable) {
    throw new Error("Irrevocable stream cannot be cancelled early");
  }
  if (validUntil >= datum.endTime) {
    throw new Error("Early cancel upper bound must be strictly before endTime");
  }
  const networkId = input.networkId ?? 0;
  const minLovelace = input.minUtxoLovelace ?? DEFAULT_MIN_UTXO_LOVELACE;
  const script = streamVaultScript(input.settings);
  const scriptInput = toPlutusScriptInput(script, input.streamVaultRefUtxo);
  const owedBundle = computeCancelOwedBundle(
    datum,
    input.streamUtxo.output.amount,
    validUntil,
  );
  const payoutLabel = "cancel_payout";
  const hasOwed = owedBundle.length > 0;

  return [
    authorizationParts(datum.employer, input.authorizer),
    validity({ from: input.validFrom, until: validUntil }),
    spend.plutus({
      utxo: input.streamUtxo,
      script: scriptInput,
      redeemer: {
        data: (tx) =>
          cancelEarlyRedeemer(hasOwed ? tx.output(payoutLabel) : null),
      },
    }),
    mint.plutus({
      script: scriptInput,
      redeemer: { data: closeStreamsRedeemer() },
      assets: { [datum.streamId]: -1n },
    }),
    hasOwed &&
      output({
        label: payoutLabel,
        address: credentialToAddress(datum.beneficiary, networkId),
        value: bundleToAssets(owedBundle, minLovelace),
        datum: { type: "inline", data: cancelPayoutReceiptData(datum.streamId) },
      }),
  ];
}

export interface RecoverStreamPartsInput {
  settings: SettingsRef;
  streamUtxo: UTxO;
  datum: StreamDatum;
  validFrom: number;
  authorizer?: ScriptAuthorizer;
  streamVaultRefUtxo?: UTxO;
}

export function recoverStreamParts(input: RecoverStreamPartsInput): PartEntry[] {
  if (input.validFrom <= input.datum.recoveryTime) {
    throw new Error("Recover validFrom must be strictly after recoveryTime");
  }
  const script = streamVaultScript(input.settings);
  const scriptInput = toPlutusScriptInput(script, input.streamVaultRefUtxo);
  return [
    authorizationParts(input.datum.employer, input.authorizer),
    validity({ from: input.validFrom }),
    spend.plutus({
      utxo: input.streamUtxo,
      script: scriptInput,
      redeemer: { data: recoverRedeemer() },
    }),
    mint.plutus({
      script: scriptInput,
      redeemer: { data: closeStreamsRedeemer() },
      assets: { [input.datum.streamId]: -1n },
    }),
  ];
}

// -----------------------------------------------------------------------------
// Stateful Contract Helper Class
// -----------------------------------------------------------------------------

export type StreamVaultContractInput = {
  provider: ChainClient;
  network: NetworkInput;
  wallet: TxWallet;
  settings: SettingsRef;
};

export class StreamVaultContract {
  readonly provider: ChainClient;
  readonly wallet: TxWallet;
  readonly settings: SettingsRef;
  readonly networkId: 0 | 1;
  readonly builder: TxBuilder;

  constructor(input: StreamVaultContractInput) {
    this.provider = input.provider;
    this.wallet = input.wallet;
    this.settings = input.settings;
    this.networkId = networkConfig(input.network).networkId === 1 ? 1 : 0;
    this.builder = new TxBuilder({
      network: input.network,
      provider: input.provider,
    });
  }

  getScripts() {
    const script = streamVaultScript(this.settings);
    const policyId = resolveScriptHash(script.code, script.version);
    const address = streamVaultAddress(this.settings, this.networkId);
    return { script, policyId, address };
  }

  async openStreams(specs: OpenStreamSpec[]): Promise<BuiltTx> {
    const settingsUtxo = await findSettingsUtxo(this.provider, this.settings);
    if (!settingsUtxo) {
      throw new Error(`Settings UTxO not found at ${this.settings.address}`);
    }
    const { state } = decodeSettings(settingsUtxo.output.plutusData!);
    const { utxos } = await this.builder.readPayer(this.wallet);

    const usedKeys = new Set<string>();
    const entries = specs.map((spec) => {
      let seed = spec.seedUtxo;
      if (!seed) {
        const found = utxos.find(
          (u) => !u.script && !usedKeys.has(`${u.txHash}#${u.outputIndex}`),
        );
        seed = found ? toMeshUtxo(found) : undefined;
      }
      if (!seed) {
        throw new Error(
          `Not enough distinct wallet UTxOs to seed ${specs.length} stream(s)`,
        );
      }
      usedKeys.add(`${seed.input.txHash}#${seed.input.outputIndex}`);
      return { seedUtxo: seed, spec };
    });

    const parts = openStreamsParts({
      settings: this.settings,
      settingsUtxo,
      protocolParams: state.current,
      streams: entries,
      networkId: this.networkId,
    });
    return this.builder.build(parts, { payer: this.wallet });
  }

  async claimStream(
    streamUtxo: UTxO,
    nowMs?: number,
    authorizer?: ScriptAuthorizer,
  ): Promise<BuiltTx> {
    const datum = decodeStreamDatum(streamUtxo.output.plutusData!);
    const rawNow = nowMs ?? (await chainTime(this.provider));
    const alignedNow = slotStart(this.builder, rawNow);
    const parts = claimStreamParts({
      settings: this.settings,
      streamUtxo,
      datum,
      validFrom: alignedNow,
      authorizer,
    });
    return this.builder.build(parts, { payer: this.wallet });
  }

  async cancelStreamEarly(
    streamUtxo: UTxO,
    ttlMs = DEFAULT_CANCEL_TTL_MS,
    nowMs?: number,
    authorizer?: ScriptAuthorizer,
  ): Promise<BuiltTx> {
    const datum = decodeStreamDatum(streamUtxo.output.plutusData!);
    const rawNow = nowMs ?? (await chainTime(this.provider));
    const alignedFrom = slotStart(this.builder, rawNow);
    const alignedUntil = slotStart(
      this.builder,
      Math.min(rawNow + ttlMs, datum.endTime - 2000),
    );
    const parts = cancelStreamEarlyParts({
      settings: this.settings,
      streamUtxo,
      datum,
      validFrom: alignedFrom,
      validUntil: alignedUntil,
      networkId: this.networkId,
      authorizer,
    });
    return this.builder.build(parts, { payer: this.wallet });
  }

  async recoverStream(
    streamUtxo: UTxO,
    nowMs?: number,
    authorizer?: ScriptAuthorizer,
  ): Promise<BuiltTx> {
    const datum = decodeStreamDatum(streamUtxo.output.plutusData!);
    const rawNow = nowMs ?? (await chainTime(this.provider));
    const alignedNow = slotStart(this.builder, rawNow);
    const parts = recoverStreamParts({
      settings: this.settings,
      streamUtxo,
      datum,
      validFrom: alignedNow,
      authorizer,
    });
    return this.builder.build(parts, { payer: this.wallet });
  }

  async fetchActiveStreams(): Promise<ActiveStream[]> {
    const { address, policyId } = this.getScripts();
    const utxos = await this.provider.fetchAddressUTxOs(address);
    const result: ActiveStream[] = [];
    for (const utxo of utxos) {
      if (!utxo.output.plutusData) continue;
      try {
        const datum = decodeStreamDatum(utxo.output.plutusData);
        const expectedUnit = policyId + datum.streamId;
        const hasNft = utxo.output.amount.some(
          (a) => a.unit === expectedUnit && BigInt(a.quantity) === 1n,
        );
        if (hasNft) {
          result.push({ utxo, datum });
        }
      } catch {
        // Ignore unrelated UTxOs at script address
      }
    }
    return result;
  }
}
