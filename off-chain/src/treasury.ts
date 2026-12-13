import {
  applyParamsToScript,
  type Asset,
  type BuiltTx,
  type Data,
  deserializeDatum,
  mConStr0,
  networkConfig,
  type NetworkInput,
  output,
  type PartEntry,
  type PlutusScript,
  referenceInput,
  resolveScriptHash,
  spend,
  toMeshUtxo,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
  guard,
  withdrawal,
} from "@meshsdk/core";
import {
  type Credential,
  credentialToData,
  invokeWithdrawalScript,
  launchParts,
  lovelaceSpendingPeriodLimitScript,
  SETTINGS_TOKEN_NAME,
  settingsScript,
  settingsScriptAddress,
  smartWalletScript,
  smartWalletScriptAddress,
  slotStart,
  type SpendingPeriodState,
  spendingPeriodStateToData,
  walletConfigToData,
  walletDatumToData,
  walletDepositParts,
  walletMintParts,
  type WalletConfig,
  type WalletDatum,
  type WalletParams,
  walletSpendRedeemer,
} from "@contracts-library/meshjs";

import { getBundledValidators, LANGUAGE_VERSION } from "./blueprint.js";
import {
  chainTime,
  type ChainClient,
  constrIndex,
  decodeSettings,
  findSettingsUtxo,
  paymentKeyHash,
  type PlutusJson,
  type SettingsDeployment,
  type SettingsRef,
} from "./settings.js";
import {
  computeProtocolFee,
  DEFAULT_MIN_UTXO_LOVELACE,
  type OpenStreamSpec,
  openStreamsParts,
  publishReferenceScriptsParts,
  streamVaultPolicyId,
  toPlutusScriptInput,
} from "./streams.js";

export type TreasuryRefScripts = {
  streamVault?: UTxO;
  wallet?: UTxO;
  periodLimit?: UTxO;
  payrollGuard?: UTxO;
};

function invokeOrRefWithdrawal(script: PlutusScript, refUtxo?: UTxO): PartEntry {
  if (!refUtxo) return invokeWithdrawalScript(script);
  return withdrawal.plutus({
    script: toPlutusScriptInput(script, refUtxo),
    redeemer: { data: mConStr0([]) },
    amount: 0n,
  });
}

function stripInlineDataHash(utxo: UTxO): UTxO {
  if (utxo.output.plutusData !== undefined && utxo.output.dataHash !== undefined) {
    return {
      ...utxo,
      output: {
        ...utxo.output,
        dataHash: undefined,
      },
    };
  }
  return utxo;
}

function buildWalletDatum(
  periodLimitHash: string,
  payrollGuardHash: string,
  periodState: SpendingPeriodState,
): WalletDatum {
  const spenders = [
    {
      scriptHash: periodLimitHash,
      data: spendingPeriodStateToData(periodState),
    },
    {
      scriptHash: payrollGuardHash,
      data: 0,
    },
  ].sort((a, b) => a.scriptHash.localeCompare(b.scriptHash));
  return { spenders, depositors: [] };
}

export const DEFAULT_TREASURY_TOKEN_NAME = "706179726f6c6c5f7472656173757279"; // "payroll_treasury"
export const DEFAULT_SPEND_TTL_MS = 120_000;

export type TreasuryDeployment = {
  walletTokenName: string;
  walletSeedUtxo: { txHash: string; outputIndex: number };
  walletSettingsDeployment: SettingsDeployment;
  adminKeyHash: string;
  periodIntervalMs: number;
  maxSpendPerPeriod: bigint;
  protocolSettings: SettingsRef;
};

export type TreasuryState = {
  address: string;
  walletUtxo: UTxO;
  lovelaceBalance: bigint;
  periodState: SpendingPeriodState;
  remainingInPeriod: bigint;
  maxSpendPerPeriod: bigint;
  periodIntervalMs: number;
  walletConfig: WalletConfig;
  payrollGuardHash: string;
  periodLimitHash: string;
};

export function nextPeriodEnd(timeMs: number, intervalMs: number): number {
  if (intervalMs <= 0) throw new Error("intervalMs must be > 0");
  return (Math.floor(timeMs / intervalMs) + 1) * intervalMs;
}

export function computeNextPeriodState(
  current: SpendingPeriodState,
  txSpendLovelace: bigint,
  lowerBoundMs: number,
  intervalMs: number,
): SpendingPeriodState {
  const period = nextPeriodEnd(lowerBoundMs, intervalMs);
  const accSpend =
    current.period === period
      ? current.accSpend + Number(txSpendLovelace)
      : Number(txSpendLovelace);
  return { period, accSpend };
}

export function walletSettingsScriptFor(deployment: SettingsDeployment) {
  const auth = { kind: "key", hash: deployment.authKeyHash } as const;
  return settingsScript({
    seedUtxo: deployment.seedUtxo,
    proposeAuth: auth,
    applyAuth: auth,
    applyDelay: deployment.applyDelay,
    settingsTokenName: SETTINGS_TOKEN_NAME,
  });
}

export function walletSettingsRefFor(
  deployment: SettingsDeployment,
  networkId: number,
): SettingsRef {
  const script = walletSettingsScriptFor(deployment);
  return {
    policyId: resolveScriptHash(script.code, script.version),
    tokenName: SETTINGS_TOKEN_NAME,
    address: settingsScriptAddress(script, networkId),
  };
}

export function payrollGuardScript(params: {
  wallet: Credential;
  walletTokenName: string;
  streamVaultHash: string;
  settings: SettingsRef;
}): PlutusScript {
  const { payrollGuardPublish } = getBundledValidators();
  return {
    code: applyParamsToScript(
      payrollGuardPublish,
      [
        credentialToData(params.wallet),
        params.walletTokenName,
        params.streamVaultHash,
        params.settings.policyId,
        params.settings.tokenName,
      ],
      "Mesh",
    ),
    version: LANGUAGE_VERSION,
  };
}

export function deriveTreasuryScripts(
  deployment: TreasuryDeployment,
  networkId: 0 | 1 = 0,
) {
  const walletSettingsRef = walletSettingsRefFor(
    deployment.walletSettingsDeployment,
    networkId,
  );
  const walletParams: WalletParams = {
    seedUtxo: deployment.walletSeedUtxo,
    settingsPolicy: walletSettingsRef.policyId,
    settingsTokenName: walletSettingsRef.tokenName,
    walletTokenName: deployment.walletTokenName,
    admin: { kind: "key", hash: deployment.adminKeyHash },
  };
  const walletScript = smartWalletScript(walletParams);
  const walletHash = resolveScriptHash(walletScript.code, walletScript.version);
  const walletAddress = smartWalletScriptAddress(walletScript, networkId);
  const walletCred: Credential = { kind: "script", hash: walletHash };

  const periodLimitScript = lovelaceSpendingPeriodLimitScript({
    wallet: walletCred,
    walletTokenName: deployment.walletTokenName,
    interval: deployment.periodIntervalMs,
    maxSpend: Number(deployment.maxSpendPerPeriod),
  });
  const periodLimitHash = resolveScriptHash(
    periodLimitScript.code,
    periodLimitScript.version,
  );

  const streamVaultHash = streamVaultPolicyId(deployment.protocolSettings);
  const guardScript = payrollGuardScript({
    wallet: walletCred,
    walletTokenName: deployment.walletTokenName,
    streamVaultHash,
    settings: deployment.protocolSettings,
  });
  const payrollGuardHash = resolveScriptHash(
    guardScript.code,
    guardScript.version,
  );

  return {
    walletSettingsRef,
    walletScript,
    walletHash,
    walletAddress,
    periodLimitScript,
    periodLimitHash,
    guardScript,
    payrollGuardHash,
  };
}

type PlutusMapEntry = { k: PlutusJson; v: PlutusJson };

export function decodeWalletConfig(datumCbor: string): WalletConfig {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  const current = json.fields?.[0];
  const fields = constrIndex(current) === 0 ? current?.fields : undefined;
  if (!fields || fields.length !== 2) {
    throw new Error("Invalid WalletConfig inside Settings datum");
  }
  const rawMembers = fields[0] as unknown as { list?: PlutusJson[] };
  const members = (rawMembers?.list ?? []).map((m) => {
    if (typeof m.bytes !== "string") throw new Error("Invalid WalletConfig member");
    return m.bytes;
  });
  if (fields[1]?.int === undefined) throw new Error("Invalid WalletConfig threshold");
  return { members, threshold: Number(fields[1].int) };
}

export function decodeSpendingPeriodState(datumCbor: string, periodLimitHash: string): SpendingPeriodState {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  const spendersMap = json.fields?.[0] as unknown as { map?: PlutusMapEntry[] };
  const entry = spendersMap?.map?.find(
    (e) => e.k?.bytes?.toLowerCase() === periodLimitHash.toLowerCase(),
  );
  if (!entry) {
    throw new Error(`Period limit script ${periodLimitHash} not found in WalletDatum`);
  }
  const fields = constrIndex(entry.v) === 0 ? entry.v?.fields : undefined;
  if (!fields || fields.length !== 2 || fields[0]?.int === undefined || fields[1]?.int === undefined) {
    throw new Error("Invalid SpendingPeriodState in WalletDatum");
  }
  return {
    period: Number(fields[0].int),
    accSpend: Number(fields[1].int),
  };
}

function subtractAssets(base: Asset[], spendAssets: Asset[]): Asset[] {
  const out = base.map((a) => ({ ...a }));
  for (const s of spendAssets) {
    const existing = out.find((a) => a.unit === s.unit);
    if (!existing) throw new Error(`Treasury lacks asset ${s.unit}`);
    const rem = BigInt(existing.quantity) - BigInt(s.quantity);
    if (rem < 0n) throw new Error(`Insufficient treasury balance for ${s.unit}`);
    existing.quantity = rem.toString();
  }
  return out.filter((a) => BigInt(a.quantity) > 0n);
}

export class PayrollTreasuryContract {
  readonly provider: ChainClient;
  readonly wallet: TxWallet;
  readonly network: NetworkInput;
  readonly networkId: 0 | 1;
  readonly builder: TxBuilder;

  constructor(input: {
    provider: ChainClient;
    network: NetworkInput;
    wallet: TxWallet;
  }) {
    this.provider = input.provider;
    this.wallet = input.wallet;
    this.network = input.network;
    this.networkId = networkConfig(input.network).networkId === 1 ? 1 : 0;
    this.builder = new TxBuilder({
      network: input.network,
      provider: input.provider,
    });
  }

  async buildLaunchWalletSettings(input: {
    members?: string[];
    threshold?: number;
    applyDelay?: number;
  }): Promise<{ built: BuiltTx; deployment: SettingsDeployment }> {
    const { utxos, changeAddress } = await this.builder.readPayer(this.wallet);
    const seed = utxos[0];
    if (!seed) throw new Error("No UTxOs found in wallet");
    const authKeyHash = paymentKeyHash(changeAddress);
    const members = input.members ?? [authKeyHash];
    const threshold = input.threshold ?? 1;
    const deployment: SettingsDeployment = {
      seedUtxo: { txHash: seed.txHash, outputIndex: seed.outputIndex },
      authKeyHash,
      applyDelay: input.applyDelay ?? 0,
    };
    const parts = launchParts({
      script: walletSettingsScriptFor(deployment),
      seedUtxo: toMeshUtxo(seed),
      datum: {
        current: walletConfigToData({ members, threshold }),
        next: null,
        nextApply: null,
      },
      applyAuth: { kind: "key", hash: authKeyHash },
      networkId: this.networkId,
      minUtxoLovelace: 2_500_000n,
    });
    const built = await this.builder.build(parts, { payer: this.wallet });
    return { built, deployment };
  }

  async buildMintTreasury(input: {
    walletSettingsDeployment: SettingsDeployment;
    protocolSettings: SettingsRef;
    periodIntervalMs: number;
    maxSpendPerPeriod: bigint;
    walletTokenName?: string;
    adminKeyHash?: string;
  }): Promise<{ built: BuiltTx; deployment: TreasuryDeployment }> {
    const { utxos, changeAddress } = await this.builder.readPayer(this.wallet);
    const seed = utxos[0];
    if (!seed) throw new Error("No UTxOs found in wallet");
    const adminKeyHash = input.adminKeyHash ?? paymentKeyHash(changeAddress);
    const walletTokenName = input.walletTokenName ?? DEFAULT_TREASURY_TOKEN_NAME;

    const deployment: TreasuryDeployment = {
      walletTokenName,
      walletSeedUtxo: { txHash: seed.txHash, outputIndex: seed.outputIndex },
      walletSettingsDeployment: input.walletSettingsDeployment,
      adminKeyHash,
      periodIntervalMs: input.periodIntervalMs,
      maxSpendPerPeriod: input.maxSpendPerPeriod,
      protocolSettings: input.protocolSettings,
    };

    const scripts = deriveTreasuryScripts(deployment, this.networkId);
    const initialDatum = buildWalletDatum(
      scripts.periodLimitHash,
      scripts.payrollGuardHash,
      { period: 0, accSpend: 0 },
    );

    const parts = walletMintParts({
      script: scripts.walletScript,
      walletTokenName,
      seedUtxo: toMeshUtxo(seed),
      datum: initialDatum,
      admin: { kind: "key", hash: adminKeyHash },
      registerScripts: [scripts.periodLimitScript, scripts.guardScript],
      networkId: this.networkId,
    });
    const built = await this.builder.build(parts, { payer: this.wallet });
    return { built, deployment };
  }

  async fetchState(deployment: TreasuryDeployment): Promise<TreasuryState> {
    const scripts = deriveTreasuryScripts(deployment, this.networkId);
    const walletNftUnit = scripts.walletHash + deployment.walletTokenName;
    const [walletUtxos, settingsUtxo] = await Promise.all([
      this.provider.fetchAddressUTxOs(scripts.walletAddress, walletNftUnit),
      findSettingsUtxo(this.provider, scripts.walletSettingsRef),
    ]);
    const rawWalletUtxo = walletUtxos.find((u) => u.output.plutusData !== undefined);
    if (!rawWalletUtxo) {
      throw new Error(`Treasury Smart Wallet UTxO not found at ${scripts.walletAddress}`);
    }
    const walletUtxo = stripInlineDataHash(rawWalletUtxo);
    if (!settingsUtxo) {
      throw new Error(`Wallet Settings UTxO not found at ${scripts.walletSettingsRef.address}`);
    }
    const lovelaceBalance = BigInt(
      walletUtxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0",
    );
    const periodState = decodeSpendingPeriodState(
      walletUtxo.output.plutusData!,
      scripts.periodLimitHash,
    );
    const walletConfig = decodeWalletConfig(settingsUtxo.output.plutusData!);
    const now = await chainTime(this.provider);
    const currentPeriod = nextPeriodEnd(now, deployment.periodIntervalMs);
    const spentThisPeriod =
      periodState.period === currentPeriod ? BigInt(periodState.accSpend) : 0n;
    const remainingInPeriod =
      deployment.maxSpendPerPeriod > spentThisPeriod
        ? deployment.maxSpendPerPeriod - spentThisPeriod
        : 0n;

    return {
      address: scripts.walletAddress,
      walletUtxo,
      lovelaceBalance,
      periodState,
      remainingInPeriod,
      maxSpendPerPeriod: deployment.maxSpendPerPeriod,
      periodIntervalMs: deployment.periodIntervalMs,
      walletConfig,
      payrollGuardHash: scripts.payrollGuardHash,
      periodLimitHash: scripts.periodLimitHash,
    };
  }

  async deposit(
    deployment: TreasuryDeployment,
    amountLovelace: bigint,
  ): Promise<BuiltTx> {
    const scripts = deriveTreasuryScripts(deployment, this.networkId);
    const state = await this.fetchState(deployment);
    const datum = buildWalletDatum(
      scripts.periodLimitHash,
      scripts.payrollGuardHash,
      state.periodState,
    );
    const parts = walletDepositParts({
      script: scripts.walletScript,
      walletUtxo: state.walletUtxo,
      datum,
      deposit: [{ unit: "lovelace", quantity: amountLovelace.toString() }],
    });
    return this.builder.build(parts, { payer: this.wallet });
  }

  /**
   * Publish CIP-33 reference script UTxOs (up to 2 scripts per tx keeps size
   * safely below 16 KB) so subsequent SmartWallet + StreamVault transactions
   * only carry reference inputs instead of ~19 KB of inline witness scripts.
   */
  async buildPublishReferenceScripts(
    scripts: PlutusScript[],
    holderAddress?: string,
  ): Promise<BuiltTx> {
    const { changeAddress } = await this.builder.readPayer(this.wallet);
    const parts = publishReferenceScriptsParts(
      scripts,
      holderAddress ?? changeAddress,
    );
    return this.builder.build(parts, { payer: this.wallet });
  }

  /**
   * Atomically spend from the Corporate Smart Wallet Treasury (enforcing M-of-N,
   * `lovelace_spending_period_limit`, and `payroll_guard`) to open a stream in
   * `stream_vault` and pay its protocol fee receipt.
   */
  async openStreamFromTreasury(
    deployment: TreasuryDeployment,
    spec: Omit<OpenStreamSpec, "employer" | "seedUtxo">,
    signerKeyHashes?: string[],
    nowMs?: number,
    refScripts?: TreasuryRefScripts,
  ): Promise<BuiltTx> {
    const scripts = deriveTreasuryScripts(deployment, this.networkId);
    const [state, walletSettingsUtxo, protocolSettingsUtxo, payerInfo] =
      await Promise.all([
        this.fetchState(deployment),
        findSettingsUtxo(this.provider, scripts.walletSettingsRef),
        findSettingsUtxo(this.provider, deployment.protocolSettings),
        this.builder.readPayer(this.wallet),
      ]);
    if (!walletSettingsUtxo) throw new Error("Wallet Settings UTxO not found");
    if (!protocolSettingsUtxo) throw new Error("Protocol Settings UTxO not found");

    const { state: protoState } = decodeSettings(
      protocolSettingsUtxo.output.plutusData!,
    );
    const payerKeyHash = paymentKeyHash(payerInfo.changeAddress);
    const signers = signerKeyHashes ?? [payerKeyHash];
    const seed = payerInfo.utxos.find((u) => !u.script);
    if (!seed) throw new Error("Payer wallet has no non-reference UTxOs to seed stream");

    const adaAsset = spec.vesting.find(
      (a) => a.policyId === "" && a.assetName === "",
    );
    const streamLovelace =
      adaAsset && adaAsset.total > DEFAULT_MIN_UTXO_LOVELACE
        ? adaAsset.total
        : DEFAULT_MIN_UTXO_LOVELACE;
    const rawFee = computeProtocolFee(
      spec.vesting,
      protoState.current.feeBps,
      protoState.current.minFeeLovelace,
    );
    const feeLovelace =
      rawFee > 0n
        ? rawFee > DEFAULT_MIN_UTXO_LOVELACE
          ? rawFee
          : DEFAULT_MIN_UTXO_LOVELACE
        : 0n;

    const totalOutflowLovelace = streamLovelace + feeLovelace;
    const outflowAssets: Asset[] = [
      { unit: "lovelace", quantity: totalOutflowLovelace.toString() },
    ];
    for (const a of spec.vesting) {
      if (a.policyId !== "") {
        outflowAssets.push({
          unit: a.policyId + a.assetName,
          quantity: a.total.toString(),
        });
      }
    }

    const changeAmount = subtractAssets(state.walletUtxo.output.amount, outflowAssets);
    const rawNow = nowMs ?? (await chainTime(this.provider));
    const alignedFrom = slotStart(this.builder, rawNow);
    const period = nextPeriodEnd(alignedFrom, deployment.periodIntervalMs);
    const rawUntil = Math.min(alignedFrom + DEFAULT_SPEND_TTL_MS, period - 2000);
    if (rawUntil <= alignedFrom) {
      throw new Error("Too close to period boundary; retry in a moment");
    }
    const alignedUntil = slotStart(this.builder, rawUntil);

    const nextPeriodState = computeNextPeriodState(
      state.periodState,
      totalOutflowLovelace,
      alignedFrom,
      deployment.periodIntervalMs,
    );

    const nextWalletDatum = buildWalletDatum(
      scripts.periodLimitHash,
      scripts.payrollGuardHash,
      nextPeriodState,
    );

    const cleanWalletSettingsUtxo = stripInlineDataHash(walletSettingsUtxo);
    const cleanProtocolSettingsUtxo = stripInlineDataHash(protocolSettingsUtxo);

    const walletParts: PartEntry[] = [
      signers.map((keyHash) => guard.pubKey({ keyHash })),
      invokeOrRefWithdrawal(scripts.periodLimitScript, refScripts?.periodLimit),
      invokeOrRefWithdrawal(scripts.guardScript, refScripts?.payrollGuard),
      validity({ from: alignedFrom, until: alignedUntil }),
      spend.plutus({
        utxo: state.walletUtxo,
        script: toPlutusScriptInput(scripts.walletScript, refScripts?.wallet),
        redeemer: { data: walletSpendRedeemer() },
      }),
      referenceInput({ utxo: cleanWalletSettingsUtxo }),
      output({
        label: "wallet",
        address: state.walletUtxo.output.address,
        value: changeAmount,
        datum: { type: "inline", data: walletDatumToData(nextWalletDatum) },
      }),
    ];

    const streamParts = openStreamsParts({
      settings: deployment.protocolSettings,
      settingsUtxo: cleanProtocolSettingsUtxo,
      protocolParams: protoState.current,
      streamVaultRefUtxo: refScripts?.streamVault,
      streams: [
        {
          seedUtxo: toMeshUtxo(seed),
          spec: {
            ...spec,
            employer: { kind: "key", hash: signers[0]! },
          },
        },
      ],
      networkId: this.networkId,
    });

    return this.builder.build([...walletParts, ...streamParts], {
      payer: this.wallet,
    });
  }

  /**
   * Direct spend to an external address (expected to be rejected on-chain by
   * `payroll_guard`, useful for adversarial verification).
   */
  async spendToExternalAddress(
    deployment: TreasuryDeployment,
    recipientAddress: string,
    amountLovelace: bigint,
    signerKeyHashes?: string[],
    nowMs?: number,
    refScripts?: TreasuryRefScripts,
  ): Promise<BuiltTx> {
    const scripts = deriveTreasuryScripts(deployment, this.networkId);
    const [state, walletSettingsUtxo, protocolSettingsUtxo, payerInfo] =
      await Promise.all([
        this.fetchState(deployment),
        findSettingsUtxo(this.provider, scripts.walletSettingsRef),
        findSettingsUtxo(this.provider, deployment.protocolSettings),
        this.builder.readPayer(this.wallet),
      ]);
    if (!walletSettingsUtxo || !protocolSettingsUtxo) {
      throw new Error("Required Settings UTxO missing");
    }
    const signers = signerKeyHashes ?? [paymentKeyHash(payerInfo.changeAddress)];
    const rawNow = nowMs ?? (await chainTime(this.provider));
    const alignedFrom = slotStart(this.builder, rawNow);
    const period = nextPeriodEnd(alignedFrom, deployment.periodIntervalMs);
    const alignedUntil = slotStart(
      this.builder,
      Math.min(alignedFrom + DEFAULT_SPEND_TTL_MS, period - 2000),
    );
    const nextPeriodState = computeNextPeriodState(
      state.periodState,
      amountLovelace,
      alignedFrom,
      deployment.periodIntervalMs,
    );
    const nextDatum = buildWalletDatum(
      scripts.periodLimitHash,
      scripts.payrollGuardHash,
      nextPeriodState,
    );
    const cleanWalletSettingsUtxo = stripInlineDataHash(walletSettingsUtxo);
    const cleanProtocolSettingsUtxo = stripInlineDataHash(protocolSettingsUtxo);
    const changeAmount = subtractAssets(state.walletUtxo.output.amount, [
      { unit: "lovelace", quantity: amountLovelace.toString() },
    ]);

    const parts: PartEntry[] = [
      signers.map((keyHash) => guard.pubKey({ keyHash })),
      invokeOrRefWithdrawal(scripts.periodLimitScript, refScripts?.periodLimit),
      invokeOrRefWithdrawal(scripts.guardScript, refScripts?.payrollGuard),
      validity({ from: alignedFrom, until: alignedUntil }),
      spend.plutus({
        utxo: state.walletUtxo,
        script: toPlutusScriptInput(scripts.walletScript, refScripts?.wallet),
        redeemer: { data: walletSpendRedeemer() },
      }),
      referenceInput({ utxo: cleanWalletSettingsUtxo }),
      referenceInput({ utxo: cleanProtocolSettingsUtxo }),
      output({
        address: recipientAddress,
        value: [{ unit: "lovelace", quantity: amountLovelace.toString() }],
      }),
      output({
        label: "wallet",
        address: state.walletUtxo.output.address,
        value: changeAmount,
        datum: { type: "inline", data: walletDatumToData(nextDatum) },
      }),
    ];
    return this.builder.build(parts, { payer: this.wallet });
  }
}

export function mEmptyUnit(): Data {
  return mConStr0([]);
}
