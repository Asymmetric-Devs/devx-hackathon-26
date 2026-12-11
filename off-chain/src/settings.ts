import {
  type BuiltTx,
  type Data,
  deserializeAddress,
  deserializeDatum,
  type IFetcher,
  type ISubmitter,
  mConStr0,
  mConStr1,
  networkConfig,
  type NetworkInput,
  resolveScriptHash,
  toMeshUtxo,
  TxBuilder,
  type TxWallet,
  type UTxO,
} from "@meshsdk/core";
import {
  applyParts,
  type Credential,
  credentialToData,
  launchParts,
  proposalTiming,
  proposeParts,
  SETTINGS_TOKEN_NAME,
  type SettingsDatum,
  type SettingsParams,
  settingsScriptAddress,
  settingsTypedScript,
} from "@contracts-library/meshjs";

export const PROPOSE_TTL_MS = 180_000;
export const MAX_FEE_BPS = 1000;

export type ChainClient = IFetcher & ISubmitter;

export type SettingsRef = {
  policyId: string;
  tokenName: string;
  address: string;
};

/** Latest block's chain time in POSIX ms. */
export async function chainTime(fetcher: IFetcher): Promise<number> {
  const block = await fetcher.get("blocks/latest");
  return Number(block.time) * 1000;
}

/** Find the UTxO holding the Settings NFT, or undefined if not on chain. */
export async function findSettingsUtxo(
  fetcher: IFetcher,
  settings: SettingsRef,
): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(
    settings.address,
    settings.policyId + settings.tokenName,
  );
  return utxos.find((u) => u.output.plutusData !== undefined);
}

export type SettingsDeployment = {
  seedUtxo: { txHash: string; outputIndex: number };
  authKeyHash: string;
  applyDelay: number;
};

export type StreamProtocolParams = {
  pauseProtocol: boolean;
  feeBps: number;
  minFeeLovelace: bigint;
  treasuryCredential: Credential;
};

export type SettingsState = {
  current: StreamProtocolParams;
  pending: { params: StreamProtocolParams; applyAfter: number } | null;
};

export function settingsParams(deployment: SettingsDeployment): SettingsParams {
  const auth = { kind: "key", hash: deployment.authKeyHash } as const;
  return {
    seedUtxo: deployment.seedUtxo,
    proposeAuth: auth,
    applyAuth: auth,
    applyDelay: deployment.applyDelay,
    settingsTokenName: SETTINGS_TOKEN_NAME,
  };
}

export function settingsScriptFor(deployment: SettingsDeployment) {
  return settingsTypedScript(settingsParams(deployment));
}

export function settingsRefFor(
  deployment: SettingsDeployment,
  networkId: number,
): SettingsRef {
  const script = settingsScriptFor(deployment);
  return {
    policyId: resolveScriptHash(script.code, script.version),
    tokenName: SETTINGS_TOKEN_NAME,
    address: settingsScriptAddress(script, networkId),
  };
}

export function assertValidProtocolParams(params: StreamProtocolParams): void {
  if (!Number.isInteger(params.feeBps) || params.feeBps < 0 || params.feeBps > MAX_FEE_BPS) {
    throw new Error(`feeBps must be an integer in [0, ${MAX_FEE_BPS}]`);
  }
  if (params.minFeeLovelace < 0n) {
    throw new Error("minFeeLovelace must be non-negative");
  }
  if (!/^[0-9a-fA-F]{56}$/.test(params.treasuryCredential.hash)) {
    throw new Error("treasuryCredential.hash must be a 28-byte hex hash");
  }
}

/**
 * `ProtocolSettings { params: StreamProtocolParams }` as Plutus Data:
 * `Constr 0 [Constr 0 [pause_protocol, fee_bps, min_fee_lovelace, treasury_credential]]`.
 */
export function protocolSettingsData(params: StreamProtocolParams): Data {
  assertValidProtocolParams(params);
  return mConStr0([
    mConStr0([
      params.pauseProtocol ? mConStr1([]) : mConStr0([]),
      params.feeBps,
      params.minFeeLovelace,
      credentialToData(params.treasuryCredential),
    ]),
  ]);
}

export type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  int?: number | bigint;
  bytes?: string;
};

export function constrIndex(value: PlutusJson | undefined): number | null {
  const index = value?.constructor;
  return typeof index === "number" || typeof index === "bigint"
    ? Number(index)
    : null;
}

export function decodeCredential(value: PlutusJson | undefined): Credential {
  const idx = constrIndex(value);
  const hash = value?.fields?.[0]?.bytes;
  if ((idx !== 0 && idx !== 1) || typeof hash !== "string") {
    throw new Error("Value is not a valid Plutus Credential");
  }
  return { kind: idx === 0 ? "key" : "script", hash };
}

function decodeProtocolParams(value: PlutusJson | undefined): StreamProtocolParams {
  const inner = constrIndex(value) === 0 ? value?.fields?.[0] : undefined;
  const fields = constrIndex(inner) === 0 ? inner?.fields : undefined;
  if (!fields || fields.length !== 4) {
    throw new Error("Settings value is not a ProtocolSettings record");
  }
  const pauseIdx = constrIndex(fields[0]);
  if (pauseIdx !== 0 && pauseIdx !== 1) {
    throw new Error("Settings pause_protocol is not a Bool");
  }
  if (fields[1]?.int === undefined || fields[2]?.int === undefined) {
    throw new Error("Settings fee fields are not integers");
  }
  return {
    pauseProtocol: pauseIdx === 1,
    feeBps: Number(fields[1].int),
    minFeeLovelace: BigInt(fields[2].int),
    treasuryCredential: decodeCredential(fields[3]),
  };
}

function decodeOption(value: PlutusJson | undefined): PlutusJson | null {
  return constrIndex(value) === 0 ? (value?.fields?.[0] ?? null) : null;
}

export function decodeSettings(datumCbor: string): {
  state: SettingsState;
  datum: SettingsDatum;
} {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  const [currentRaw, nextRaw, nextApplyRaw] = json.fields ?? [];
  const current = decodeProtocolParams(currentRaw);
  const nextValue = decodeOption(nextRaw);
  const nextApplyValue = decodeOption(nextApplyRaw);
  const pending =
    nextValue && nextApplyValue?.int !== undefined
      ? {
          params: decodeProtocolParams(nextValue),
          applyAfter: Number(nextApplyValue.int),
        }
      : null;
  return {
    state: { current, pending },
    datum: {
      current: protocolSettingsData(current),
      next: pending ? protocolSettingsData(pending.params) : null,
      nextApply: pending ? pending.applyAfter : null,
    },
  };
}

export function paymentKeyHash(address: string): string {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) {
    throw new Error("Address has no payment key hash");
  }
  return pubKeyHash;
}

export type SettingsInput = {
  provider: ChainClient;
  wallet: TxWallet;
  network: NetworkInput;
};

export async function launchSettings(
  input: SettingsInput & {
    applyDelay?: number;
    params?: Partial<StreamProtocolParams>;
  },
): Promise<{ built: BuiltTx; deployment: SettingsDeployment }> {
  const builder = new TxBuilder({ network: input.network, provider: input.provider });
  const { utxos, changeAddress } = await builder.readPayer(input.wallet);
  const seed = utxos[0];
  if (seed === undefined) throw new Error("No UTxOs found in wallet");

  const authKeyHash = paymentKeyHash(changeAddress);
  const initialParams: StreamProtocolParams = {
    pauseProtocol: input.params?.pauseProtocol ?? false,
    feeBps: input.params?.feeBps ?? 40,
    minFeeLovelace: input.params?.minFeeLovelace ?? 1_500_000n,
    treasuryCredential: input.params?.treasuryCredential ?? {
      kind: "key",
      hash: authKeyHash,
    },
  };

  const deployment: SettingsDeployment = {
    seedUtxo: { txHash: seed.txHash, outputIndex: seed.outputIndex },
    authKeyHash,
    applyDelay: input.applyDelay ?? 0,
  };

  const parts = launchParts({
    script: settingsScriptFor(deployment),
    seedUtxo: toMeshUtxo(seed),
    datum: {
      current: protocolSettingsData(initialParams),
      next: null,
      nextApply: null,
    },
    applyAuth: { kind: "key", hash: authKeyHash },
    networkId: networkConfig(input.network).networkId === 1 ? 1 : 0,
    minUtxoLovelace: 2_500_000n,
  });
  const built = await builder.build(parts, { payer: input.wallet });
  return { built, deployment };
}

export class ProtocolSettings {
  readonly ref: SettingsRef;
  private readonly input: SettingsInput;
  private readonly deployment: SettingsDeployment;
  private readonly builder: TxBuilder;

  constructor(input: SettingsInput & { deployment: SettingsDeployment }) {
    this.input = input;
    this.deployment = input.deployment;
    this.ref = settingsRefFor(
      input.deployment,
      networkConfig(input.network).networkId,
    );
    this.builder = new TxBuilder({
      network: input.network,
      provider: input.provider,
    });
  }

  async fetch(): Promise<{ utxo: UTxO; state: SettingsState; datum: SettingsDatum }> {
    const utxo = await findSettingsUtxo(this.input.provider, this.ref);
    if (utxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.ref.address}. Launch it first.`,
      );
    }
    return { utxo, ...decodeSettings(utxo.output.plutusData!) };
  }

  async read(): Promise<SettingsState> {
    return (await this.fetch()).state;
  }

  async proposeParams(
    params: StreamProtocolParams,
    now?: number,
    ttlMs = PROPOSE_TTL_MS,
  ): Promise<{ built: BuiltTx; applyAfter: number }> {
    const validFrom = now ?? (await chainTime(this.input.provider));
    const { utxo, datum } = await this.fetch();
    const timing = {
      validFrom,
      applyDelay: this.deployment.applyDelay,
      ttlMs,
    };
    const parts = proposeParts({
      ...timing,
      script: settingsScriptFor(this.deployment),
      settingsUtxo: utxo,
      datum,
      newValue: protocolSettingsData(params),
      proposeAuth: { kind: "key", hash: this.deployment.authKeyHash },
    });
    const built = await this.builder.build(parts, { payer: this.input.wallet });
    return { built, applyAfter: proposalTiming(timing).nextApply };
  }

  async proposePaused(
    paused: boolean,
    now?: number,
    ttlMs = PROPOSE_TTL_MS,
  ): Promise<{ built: BuiltTx; applyAfter: number }> {
    const { state } = await this.fetch();
    return this.proposeParams(
      { ...state.current, pauseProtocol: paused },
      now,
      ttlMs,
    );
  }

  async apply(now?: number): Promise<BuiltTx> {
    const validFrom = now ?? (await chainTime(this.input.provider));
    const { utxo, datum } = await this.fetch();
    const parts = applyParts({
      script: settingsScriptFor(this.deployment),
      settingsUtxo: utxo,
      datum,
      validFrom,
      applyAuth: { kind: "key", hash: this.deployment.authKeyHash },
    });
    return this.builder.build(parts, { payer: this.input.wallet });
  }
}
