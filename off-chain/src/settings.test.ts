import { mConStr0, serializeData } from "@meshsdk/core";
import { settingsDatumToData } from "@contracts-library/meshjs";
import { describe, expect, it } from "vitest";

import {
  decodeSettings,
  protocolSettingsData,
  type SettingsDeployment,
  settingsRefFor,
  type StreamProtocolParams,
} from "./settings.js";

const DEPLOYMENT: SettingsDeployment = {
  seedUtxo: {
    txHash: "0000000000000000000000000000000000000000000000000000000000000000",
    outputIndex: 0,
  },
  authKeyHash: "00000000000000000000000000000000000000000000000000000000",
  applyDelay: 0,
};

const PARAMS_KEY: StreamProtocolParams = {
  pauseProtocol: false,
  feeBps: 40,
  minFeeLovelace: 1_500_000n,
  treasuryCredential: {
    kind: "key",
    hash: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  },
};

const PARAMS_SCRIPT: StreamProtocolParams = {
  pauseProtocol: true,
  feeBps: 100,
  minFeeLovelace: 2_000_000n,
  treasuryCredential: {
    kind: "script",
    hash: "dddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
  },
};

describe("ProtocolSettings off-chain", () => {
  it("derives the settings NFT and address from a deployment", () => {
    const ref = settingsRefFor(DEPLOYMENT, 0);
    expect(ref.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(ref.tokenName).toBe("73657474696e6773");
    expect(ref.address.startsWith("addr_test")).toBe(true);
  });

  it("binds the instance to its seed UTxO", () => {
    const other = { ...DEPLOYMENT, seedUtxo: { ...DEPLOYMENT.seedUtxo, outputIndex: 1 } };
    expect(settingsRefFor(other, 0).policyId).not.toBe(
      settingsRefFor(DEPLOYMENT, 0).policyId,
    );
  });

  it("round-trips StreamProtocolParams with key and script treasury credentials", () => {
    const cbor = serializeData(
      settingsDatumToData({
        current: protocolSettingsData(PARAMS_KEY),
        next: protocolSettingsData(PARAMS_SCRIPT),
        nextApply: 1_700_000_000_000,
      }),
      "Mesh",
    );
    expect(decodeSettings(cbor).state).toEqual({
      current: PARAMS_KEY,
      pending: { params: PARAMS_SCRIPT, applyAfter: 1_700_000_000_000 },
    });
  });

  it("decodes a datum with no pending proposal", () => {
    const cbor = serializeData(
      settingsDatumToData({
        current: protocolSettingsData(PARAMS_KEY),
        next: null,
        nextApply: null,
      }),
      "Mesh",
    );
    expect(decodeSettings(cbor).state).toEqual({
      current: PARAMS_KEY,
      pending: null,
    });
  });

  it("rejects out-of-range feeBps and malformed datums", () => {
    expect(() =>
      protocolSettingsData({ ...PARAMS_KEY, feeBps: 1001 }),
    ).toThrow(/feeBps/);

    const cbor = serializeData(
      settingsDatumToData({ current: mConStr0([5]), next: null, nextApply: null }),
      "Mesh",
    );
    expect(() => decodeSettings(cbor)).toThrow(/not a ProtocolSettings record/);
  });
});
