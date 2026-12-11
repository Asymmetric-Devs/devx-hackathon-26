import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { type BuiltTx, MeshWallet, resolveScriptHash, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { hasBundledBlueprint } from "./blueprint.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { chainTime, launchSettings, ProtocolSettings } from "./settings.js";
import {
  addressToCredential,
  credentialToAddress,
  StreamVaultContract,
  streamVaultScript,
} from "./streams.js";
import {
  deriveTreasuryScripts,
  PayrollTreasuryContract,
  type TreasuryRefScripts,
} from "./treasury.js";

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();
const requireDevnet = (process.env.CARDANO_INIT_REQUIRE_DEVNET ?? "").trim() !== "";

if (requireDevnet && indexerUrl !== "" && !hasBundledBlueprint()) {
  describe("CardanoStream on Yaci devnet", () => {
    it("requires a bundled blueprint when devnet is live", () => {
      throw new Error("Devnet is live but blueprint is missing.");
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function signAndSubmit(built: BuiltTx): Promise<string> {
  await built.sign();
  await built.submit();
  return built.txHash;
}

async function poll<T>(
  fn: () => Promise<T>,
  ok: (v: T) => boolean,
  tries = 60,
  ms = 1000,
): Promise<T> {
  let last!: T;
  for (let i = 0; i < tries; i++) {
    last = await fn();
    if (ok(last)) return last;
    await wait(ms);
  }
  throw new Error("Timed out waiting for devnet state");
}

async function safeTopup(
  provider: YaciProvider,
  address: string,
  ada: string,
): Promise<void> {
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      await provider.addressTopup(address, ada);
      return;
    } catch (err) {
      if (attempt === 6) throw err;
      await wait(1500);
    }
  }
}

async function createFundedWallet(
  provider: YaciProvider,
  topupsAda: string[],
): Promise<{ wallet: MeshWallet; address: string }> {
  const brewed = MeshWallet.brew();
  const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  for (const ada of topupsAda) {
    await safeTopup(provider, address, ada);
  }
  await poll(
    () => provider.fetchAddressUTxOs(address),
    (utxos) => utxos.length >= topupsAda.length,
  );
  return { wallet, address };
}

(canRun ? describe : describe.skip)("CardanoStream E2E on Yaci devnet", () => {
  it("enforces fee receipt, non-custodial pause, partial claim, and early cancel", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const admin = await createFundedWallet(provider, ["10", "5000"]);
    const employer = await createFundedWallet(provider, ["10", "5000", "5000"]);
    const beneficiary = await createFundedWallet(provider, ["10", "500"]);
    const treasury = await createFundedWallet(provider, ["500"]);

    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexerUrl, adminUrl },
        mnemonic: [],
      },
      provider,
    );

    const launch = await launchSettings({
      provider,
      wallet: admin.wallet,
      network,
      applyDelay: 0,
      params: {
        pauseProtocol: false,
        feeBps: 40,
        minFeeLovelace: 1_500_000n,
        treasuryCredential: addressToCredential(treasury.address),
      },
    });
    await waitForTx(provider, await signAndSubmit(launch.built), admin.address);

    const settings = new ProtocolSettings({
      provider,
      wallet: admin.wallet,
      network,
      deployment: launch.deployment,
    });
    const employerVault = new StreamVaultContract({
      provider,
      network,
      wallet: employer.wallet,
      settings: settings.ref,
    });
    const beneficiaryVault = new StreamVaultContract({
      provider,
      network,
      wallet: beneficiary.wallet,
      settings: settings.ref,
    });

    const now = await chainTime(provider);
    const openTx = await employerVault.openStreams([
      {
        employer: addressToCredential(employer.address),
        beneficiary: addressToCredential(beneficiary.address),
        vesting: [{ policyId: "", assetName: "", total: 100_000_000n }],
        startTime: now,
        cliffTime: now,
        endTime: now + 600_000,
        recoveryTime: now + 900_000,
        cancellable: true,
      },
    ]);
    const openHash = await signAndSubmit(openTx);
    await waitForTx(provider, openHash, employer.address);

    const activeAfterOpen = await employerVault.fetchActiveStreams();
    expect(activeAfterOpen.length).toBeGreaterThanOrEqual(1);
    const stream = activeAfterOpen.find((s) => s.utxo.input.txHash === openHash);
    expect(stream).toBeDefined();

    // Verify FeeReceipt UTxO landed at protocol treasury enterprise address
    const treasuryEnterpriseAddr = credentialToAddress(
      addressToCredential(treasury.address),
      0,
    );
    const treasuryUtxos = await provider.fetchAddressUTxOs(treasuryEnterpriseAddr);
    const feeUtxo = treasuryUtxos.find((u) => u.input.txHash === openHash);
    expect(feeUtxo).toBeDefined();
    expect(feeUtxo?.output.plutusData).toBeDefined();
    expect(
      feeUtxo?.output.amount.find((a) => a.unit === "lovelace")?.quantity,
    ).toBe("1500000");

    // Partial claim by beneficiary (ensure chain time has advanced past startTime)
    await poll(
      () => chainTime(provider),
      (t) => t >= now + 5000,
      30,
      1000,
    );
    const claimTx1 = await beneficiaryVault.claimStream(stream!.utxo);
    const claimHash1 = await signAndSubmit(claimTx1);
    await waitForTx(provider, claimHash1, beneficiary.address);

    const activeAfterClaim1 = await beneficiaryVault.fetchActiveStreams();
    const contAfterClaim1 = activeAfterClaim1.find(
      (s) => s.datum.streamId === stream!.datum.streamId,
    );
    expect(contAfterClaim1).toBeDefined();
    const remAda1 = BigInt(
      contAfterClaim1!.utxo.output.amount.find((a) => a.unit === "lovelace")
        ?.quantity ?? "0",
    );
    expect(remAda1).toBeLessThan(100_000_000n);

    // Pause protocol: opening new streams must fail, existing claim must succeed
    const propose = await settings.proposePaused(true, undefined, 15_000);
    await waitForTx(provider, await signAndSubmit(propose.built), admin.address);
    await waitUntil(provider, propose.applyAfter);
    await waitForTx(provider, await signAndSubmit(await settings.apply()), admin.address);

    const now2 = await chainTime(provider);
    await expect(
      employerVault.openStreams([
        {
          employer: addressToCredential(employer.address),
          beneficiary: addressToCredential(beneficiary.address),
          vesting: [{ policyId: "", assetName: "", total: 50_000_000n }],
          startTime: now2,
          cliffTime: now2,
          endTime: now2 + 600_000,
          recoveryTime: now2 + 900_000,
          cancellable: true,
        },
      ]),
    ).rejects.toThrow();

    await wait(3000);
    const claimTx2 = await beneficiaryVault.claimStream(contAfterClaim1!.utxo);
    const claimHash2 = await signAndSubmit(claimTx2);
    await waitForTx(provider, claimHash2, beneficiary.address);

    const activeAfterClaim2 = await beneficiaryVault.fetchActiveStreams();
    const contAfterClaim2 = activeAfterClaim2.find(
      (s) => s.datum.streamId === stream!.datum.streamId,
    );
    expect(contAfterClaim2).toBeDefined();

    // Early cancel by employer: burns NFT, pays CancelPayoutReceipt to beneficiary
    await wait(3000);
    const cancelTx = await employerVault.cancelStreamEarly(contAfterClaim2!.utxo);
    const cancelHash = await signAndSubmit(cancelTx);
    await waitForTx(provider, cancelHash, employer.address);

    const activeAfterCancel = await employerVault.fetchActiveStreams();
    expect(
      activeAfterCancel.some((s) => s.datum.streamId === stream!.datum.streamId),
    ).toBe(false);

    const benEnterpriseAddr = credentialToAddress(
      addressToCredential(beneficiary.address),
      0,
    );
    const benUtxos = await provider.fetchAddressUTxOs(benEnterpriseAddr);
    const cancelPayout = benUtxos.find(
      (u) => u.input.txHash === cancelHash && u.output.plutusData !== undefined,
    );
    expect(cancelPayout).toBeDefined();
  }, 600_000);

  it("enforces Corporate SmartWallet period limits and payroll_guard outflow isolation", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const admin = await createFundedWallet(provider, ["10", "5000"]);
    const corpOperator = await createFundedWallet(provider, ["10", "5000", "5000"]);
    const employee = await createFundedWallet(provider, ["10"]);
    const attacker = await createFundedWallet(provider, ["10"]);
    const protoTreasury = await createFundedWallet(provider, ["500"]);
    const refHolder = await createFundedWallet(provider, ["10"]);

    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexerUrl, adminUrl },
        mnemonic: [],
      },
      provider,
    );

    const launch = await launchSettings({
      provider,
      wallet: admin.wallet,
      network,
      applyDelay: 0,
      params: {
        pauseProtocol: false,
        feeBps: 40,
        minFeeLovelace: 1_500_000n,
        treasuryCredential: addressToCredential(protoTreasury.address),
      },
    });
    await waitForTx(provider, await signAndSubmit(launch.built), admin.address);
    const settings = new ProtocolSettings({
      provider,
      wallet: admin.wallet,
      network,
      deployment: launch.deployment,
    });

    const treasuryContract = new PayrollTreasuryContract({
      provider,
      network,
      wallet: corpOperator.wallet,
    });

    const walletSettings = await treasuryContract.buildLaunchWalletSettings({
      threshold: 1,
      applyDelay: 0,
    });
    await waitForTx(
      provider,
      await signAndSubmit(walletSettings.built),
      corpOperator.address,
    );

    const minted = await treasuryContract.buildMintTreasury({
      walletSettingsDeployment: walletSettings.deployment,
      protocolSettings: settings.ref,
      periodIntervalMs: 600_000,
      maxSpendPerPeriod: 150_000_000n,
    });
    await waitForTx(
      provider,
      await signAndSubmit(minted.built),
      corpOperator.address,
    );

    const dep = await treasuryContract.deposit(minted.deployment, 300_000_000n);
    await waitForTx(provider, await signAndSubmit(dep), corpOperator.address);

    const stateBefore = await treasuryContract.fetchState(minted.deployment);
    expect(stateBefore.lovelaceBalance).toBeGreaterThanOrEqual(300_000_000n);

    // Publish CIP-33 reference scripts to a dedicated holder address so
    // atomic SmartWallet + StreamVault transactions stay well below 16 KB.
    const scripts = deriveTreasuryScripts(minted.deployment, 0);
    const vaultScript = streamVaultScript(settings.ref);
    const vaultHash = resolveScriptHash(vaultScript.code, vaultScript.version);

    const refTx1 = await treasuryContract.buildPublishReferenceScripts(
      [vaultScript, scripts.guardScript],
      refHolder.address,
    );
    const refHash1 = await signAndSubmit(refTx1);
    await waitForTx(provider, refHash1, refHolder.address);

    const refTx2 = await treasuryContract.buildPublishReferenceScripts(
      [scripts.walletScript, scripts.periodLimitScript],
      refHolder.address,
    );
    const refHash2 = await signAndSubmit(refTx2);
    await waitForTx(provider, refHash2, refHolder.address);

    const [refUtxos1, refUtxos2] = await Promise.all([
      provider.fetchUTxOs(refHash1),
      provider.fetchUTxOs(refHash2),
    ]);
    const refScripts: TreasuryRefScripts = {
      streamVault: refUtxos1.find((u) => u.output.scriptHash === vaultHash),
      payrollGuard: refUtxos1.find(
        (u) => u.output.scriptHash === scripts.payrollGuardHash,
      ),
      wallet: refUtxos2.find((u) => u.output.scriptHash === scripts.walletHash),
      periodLimit: refUtxos2.find(
        (u) => u.output.scriptHash === scripts.periodLimitHash,
      ),
    };
    expect(refScripts.streamVault).toBeDefined();
    expect(refScripts.payrollGuard).toBeDefined();
    expect(refScripts.wallet).toBeDefined();
    expect(refScripts.periodLimit).toBeDefined();

    // Valid payroll stream from SmartWallet: 80 ADA + 1.5 ADA fee = 81.5 ADA <= 150 ADA cap
    const now = await chainTime(provider);
    const openFromTreasury = await treasuryContract.openStreamFromTreasury(
      minted.deployment,
      {
        beneficiary: addressToCredential(employee.address),
        vesting: [{ policyId: "", assetName: "", total: 80_000_000n }],
        startTime: now,
        cliffTime: now,
        endTime: now + 600_000,
        recoveryTime: now + 900_000,
        cancellable: true,
      },
      undefined,
      undefined,
      refScripts,
    );
    await waitForTx(
      provider,
      await signAndSubmit(openFromTreasury),
      corpOperator.address,
    );

    const stateAfter = await treasuryContract.fetchState(minted.deployment);
    expect(stateAfter.periodState.accSpend).toBe(81_500_000);

    // Adversarial 1: Siphon to external address must be rejected by payroll_guard
    await expect(
      treasuryContract.spendToExternalAddress(
        minted.deployment,
        attacker.address,
        20_000_000n,
        undefined,
        undefined,
        refScripts,
      ),
    ).rejects.toThrow();

    // Adversarial 2: Exceeding period limit (81.5 + 101.5 > 150 ADA) must be rejected
    await expect(
      treasuryContract.openStreamFromTreasury(
        minted.deployment,
        {
          beneficiary: addressToCredential(employee.address),
          vesting: [{ policyId: "", assetName: "", total: 100_000_000n }],
          startTime: now,
          cliffTime: now,
          endTime: now + 600_000,
          recoveryTime: now + 900_000,
          cancellable: true,
        },
        undefined,
        undefined,
        refScripts,
      ),
    ).rejects.toThrow();
  }, 600_000);
});
