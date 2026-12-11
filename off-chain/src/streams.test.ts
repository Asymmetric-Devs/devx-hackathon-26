import { serializeData } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { getBundledValidators, hasBundledBlueprint } from "./blueprint.js";
import { type SettingsDeployment, settingsRefFor } from "./settings.js";
import {
  computeCancelOwedBundle,
  computeProtocolFee,
  computeStreamId,
  computeStreamSnapshot,
  decodeStreamDatum,
  streamDatumToData,
  type StreamDatum,
  streamVaultAddress,
  streamVaultPolicyId,
  vestedQuantity,
} from "./streams.js";

const bundled = hasBundledBlueprint();

const DEPLOYMENT: SettingsDeployment = {
  seedUtxo: {
    txHash: "0000000000000000000000000000000000000000000000000000000000000000",
    outputIndex: 0,
  },
  authKeyHash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  applyDelay: 0,
};

const SEED = {
  txHash: "0000000000000000000000000000000000000000000000000000000000000001",
  outputIndex: 0,
};

const SAMPLE_DATUM: StreamDatum = {
  streamId: computeStreamId(SEED),
  employer: {
    kind: "key",
    hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  },
  beneficiary: {
    kind: "key",
    hash: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  },
  vesting: [{ policyId: "", assetName: "", total: 100_000_000n }],
  startTime: 1_000_000,
  cliffTime: 1_020_000,
  endTime: 1_100_000,
  recoveryTime: 1_200_000,
  cancellable: true,
};

describe("CardanoStream streams off-chain", () => {
  it("computes the exact same stream_id hash as Aiken", () => {
    expect(computeStreamId(SEED)).toBe(
      "52a97949c55273ae17940713bf0137ee60b1ee28fc4c6186ded5883ad9f376a1",
    );
  });

  it("computes protocol fee with min floor and bps", () => {
    const small = [{ policyId: "", assetName: "", total: 100_000_000n }];
    const large = [{ policyId: "", assetName: "", total: 1_000_000_000n }];
    expect(computeProtocolFee(small, 40, 1_500_000n)).toBe(1_500_000n);
    expect(computeProtocolFee(large, 40, 1_500_000n)).toBe(4_000_000n);
    expect(computeProtocolFee(large, 0, 1_500_000n)).toBe(0n);
  });

  it("matches Aiken vested_quantity floor division and snapshot math", () => {
    expect(vestedQuantity(100_000_000n, 1_000_000, 1_100_000, 1_000_000)).toBe(0n);
    expect(vestedQuantity(100_000_000n, 1_000_000, 1_100_000, 1_050_000)).toBe(
      50_000_000n,
    );
    expect(vestedQuantity(100_000_000n, 1_000_000, 1_100_000, 1_200_000)).toBe(
      100_000_000n,
    );

    const snap = computeStreamSnapshot(
      SAMPLE_DATUM,
      [{ unit: "lovelace", quantity: "75000000" }],
      1_060_000,
    );
    expect(snap.vestedLovelace).toBe(60_000_000n);
    expect(snap.withdrawnLovelace).toBe(25_000_000n);
    expect(snap.claimableLovelace).toBe(35_000_000n);
    expect(snap.unvestedLovelace).toBe(40_000_000n);
  });

  it("computes early cancel owed amounts before and after cliff", () => {
    const utxoAssets = [{ unit: "lovelace", quantity: "75000000" }];
    expect(computeCancelOwedBundle(SAMPLE_DATUM, utxoAssets, 1_010_000)).toEqual([]);
    expect(computeCancelOwedBundle(SAMPLE_DATUM, utxoAssets, 1_060_000)).toEqual([
      { policyId: "", assetName: "", total: 35_000_000n },
    ]);
  });

  it("round-trips StreamDatum through Plutus Data CBOR", () => {
    const cbor = serializeData(streamDatumToData(SAMPLE_DATUM), "Mesh");
    expect(decodeStreamDatum(cbor)).toEqual(SAMPLE_DATUM);
  });

  it.runIf(bundled)("derives stream_vault policy and address bound to Settings", () => {
    const { streamVaultMint, streamVaultSpend, payrollGuardPublish, payrollGuardWithdraw } =
      getBundledValidators();
    expect(streamVaultMint).toBe(streamVaultSpend);
    expect(payrollGuardPublish).toBe(payrollGuardWithdraw);

    const refA = settingsRefFor(DEPLOYMENT, 0);
    const refB = settingsRefFor(
      { ...DEPLOYMENT, seedUtxo: { ...DEPLOYMENT.seedUtxo, outputIndex: 1 } },
      0,
    );
    const pidA = streamVaultPolicyId(refA);
    const pidB = streamVaultPolicyId(refB);
    expect(pidA).toMatch(/^[0-9a-f]{56}$/);
    expect(pidA).not.toBe(pidB);
    expect(streamVaultAddress(refA, 0).startsWith("addr_test")).toBe(true);
  });
});
