import { serializeData } from "@meshsdk/core";
import {
  settingsDatumToData,
  spendingPeriodStateToData,
  walletConfigToData,
  walletDatumToData,
} from "@contracts-library/meshjs";
import { describe, expect, it } from "vitest";

import { hasBundledBlueprint } from "./blueprint.js";
import { settingsRefFor } from "./settings.js";
import {
  computeNextPeriodState,
  decodeSpendingPeriodState,
  decodeWalletConfig,
  DEFAULT_TREASURY_TOKEN_NAME,
  deriveTreasuryScripts,
  nextPeriodEnd,
  type TreasuryDeployment,
} from "./treasury.js";

const bundled = hasBundledBlueprint();

const SEED_A = {
  txHash: "0000000000000000000000000000000000000000000000000000000000000000",
  outputIndex: 0,
};

const SEED_B = {
  txHash: "1111111111111111111111111111111111111111111111111111111111111111",
  outputIndex: 1,
};

describe("PayrollTreasury off-chain", () => {
  it("computes period boundaries and accumulation matching Aiken", () => {
    const interval = 600_000;
    expect(nextPeriodEnd(1_200_000, interval)).toBe(1_800_000);
    expect(nextPeriodEnd(1_799_999, interval)).toBe(1_800_000);

    const first = computeNextPeriodState(
      { period: 0, accSpend: 0 },
      50_000_000n,
      1_250_000,
      interval,
    );
    expect(first).toEqual({ period: 1_800_000, accSpend: 50_000_000 });

    const secondSame = computeNextPeriodState(
      first,
      30_000_000n,
      1_500_000,
      interval,
    );
    expect(secondSame).toEqual({ period: 1_800_000, accSpend: 80_000_000 });

    const rolled = computeNextPeriodState(
      secondSame,
      20_000_000n,
      1_800_000,
      interval,
    );
    expect(rolled).toEqual({ period: 2_400_000, accSpend: 20_000_000 });
  });

  it("decodes SpendingPeriodState and WalletConfig from Plutus Data CBOR", () => {
    const periodHash = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const guardHash = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const walletCbor = serializeData(
      walletDatumToData({
        spenders: [
          {
            scriptHash: periodHash,
            data: spendingPeriodStateToData({ period: 1_800_000, accSpend: 42_000_000 }),
          },
          { scriptHash: guardHash, data: 0 },
        ],
        depositors: [],
      }),
      "Mesh",
    );
    expect(decodeSpendingPeriodState(walletCbor, periodHash)).toEqual({
      period: 1_800_000,
      accSpend: 42_000_000,
    });

    const settingsCbor = serializeData(
      settingsDatumToData({
        current: walletConfigToData({
          members: ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],
          threshold: 1,
        }),
        next: null,
        nextApply: null,
      }),
      "Mesh",
    );
    expect(decodeWalletConfig(settingsCbor)).toEqual({
      members: ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],
      threshold: 1,
    });
  });

  it.runIf(bundled)("derives deterministic SmartWallet and payroll_guard scripts", () => {
    const protoRef = settingsRefFor(
      { seedUtxo: SEED_A, authKeyHash: "aa".repeat(28), applyDelay: 0 },
      0,
    );
    const deployment: TreasuryDeployment = {
      walletTokenName: DEFAULT_TREASURY_TOKEN_NAME,
      walletSeedUtxo: SEED_B,
      walletSettingsDeployment: {
        seedUtxo: SEED_A,
        authKeyHash: "aa".repeat(28),
        applyDelay: 0,
      },
      adminKeyHash: "aa".repeat(28),
      periodIntervalMs: 600_000,
      maxSpendPerPeriod: 150_000_000n,
      protocolSettings: protoRef,
    };
    const derived = deriveTreasuryScripts(deployment, 0);
    expect(derived.walletHash).toMatch(/^[0-9a-f]{56}$/);
    expect(derived.payrollGuardHash).toMatch(/^[0-9a-f]{56}$/);
    expect(derived.periodLimitHash).toMatch(/^[0-9a-f]{56}$/);
    expect(derived.walletAddress.startsWith("addr_test")).toBe(true);
  });
});
