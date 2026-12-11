import { MeshWallet, TxBuilder, type BuiltTx } from "@meshsdk/core";
import { slotStart } from "@contracts-library/meshjs";
import { beforeAll, describe, expect, it } from "vitest";

import {
  createProvider,
  createWalletFromEnv,
  type ChainProvider,
  resolveNetwork,
  topupOnDevnet,
  waitForTx,
  waitUntil,
  type VaultEnv,
} from "./node.js";
import {
  agentPayParts,
  buildAgentPay,
  buildApplyRevoke,
  buildClose,
  buildRevokeAgent,
  chainTime,
  createVault,
  decodeVaultDatum,
  deriveVault,
  findSettingsUtxo,
  findWalletUtxo,
  periodEnd,
  publishReferenceScripts,
  referenceScriptsAddress,
  readVaultState,
  waitForVaultUtxo,
  type VaultDeployment,
  type VaultPolicy,
  VaultPreCheckError,
  type VaultTxInput,
} from "./vault.js";

// Full AgentVault lifecycle on a Yaci devnet. It only runs when the devnet's
// indexer is configured (INDEXER_URL, set by devnet/scripts/devnet-test.sh or a
// persistent `just -f devnet/Justfile dev`); otherwise it is skipped, so a
// plain `just test` without yaci-devkit stays green.
//
// Rejections are script failures: the builder evaluates every script before it
// would submit, and a failing spender / wallet script aborts the build.

const INDEXER_URL = (process.env.INDEXER_URL ?? "").trim();
const ADMIN_URL = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const ADA = 1_000_000;

const POLICY_BASE: Omit<VaultPolicy, "allowedRecipients"> = {
  budgetLovelace: 50 * ADA,
  intervalMs: 24 * 3600 * 1000,
  maxNetworkFee: 2 * ADA,
  feeBps: 1000, // 10%, so a couple of payments force a settlement
  maxAccrued: 2 * ADA,
};

/** A script-evaluation (phase-2) failure reported by Mesh or the ledger. */
const SCRIPT_FAILURE = /script evaluation failed|evaluateTx|ScriptFailures|ValidationTagMismatch|PlutusFailure|phase-?2/i;

async function expectScriptRejection(attempt: () => Promise<unknown>, label: string) {
  let error: unknown;
  try {
    await attempt();
  } catch (e) {
    error = e;
  }
  expect(error, `${label} must be rejected`).toBeDefined();
  const message = error instanceof Error ? `${error.message} ${JSON.stringify((error as { details?: unknown }).details ?? "", (_, v) => (typeof v === "bigint" ? v.toString() : v))}` : String(error);
  console.info(`[rejected] ${label}: ${message.slice(0, 300)}`);
  expect(message, `${label}: ${message}`).toMatch(SCRIPT_FAILURE);
  expect(error, `${label} must not be an off-chain pre-check`).not.toBeInstanceOf(VaultPreCheckError);
  return message;
}

describe.skipIf(INDEXER_URL === "")("AgentVault lifecycle (Yaci devnet)", () => {
  let provider: ChainProvider;
  let owner: { wallet: MeshWallet; address: string; input: VaultTxInput };
  let agent: { wallet: MeshWallet; address: string; input: VaultTxInput };
  let shop: string;
  let outsider: string;
  let treasury: string;
  let deployment: VaultDeployment;
  let feeInline = 0n;
  let refDeposit = 0n;

  const submit = async (who: { wallet: MeshWallet; address: string }, built: BuiltTx, watch = who.address) => {
    await built.sign();
    await built.submit();
    await waitForTx(provider, built.txHash, watch);
    return built.txHash;
  };
  const lovelaceAt = async (address: string) =>
    (await provider.fetchAddressUTxOs(address)).reduce(
      (sum, u) => sum + BigInt(u.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0"),
      0n,
    );

  beforeAll(async () => {
    const env: VaultEnv = {
      network: "preprod",
      networkId: 0,
      provider: { kind: "yaci", url: INDEXER_URL, adminUrl: ADMIN_URL },
      mnemonic: MeshWallet.brew(),
      agentMnemonic: MeshWallet.brew(),
      treasuryAddress: "",
    };
    provider = createProvider(env.provider);
    const network = await resolveNetwork(env, provider);
    const make = async (role: "owner" | "agent") => {
      const { wallet } = await createWalletFromEnv(env, role, provider);
      const address = await wallet.getChangeAddress();
      return { wallet, address, input: { provider, wallet, network } satisfies VaultTxInput };
    };
    owner = await make("owner");
    agent = await make("agent");
    await topupOnDevnet(provider, owner.address, "2000");
    await topupOnDevnet(provider, agent.address, "20");
    const plain = async () => {
      const w = new MeshWallet({
        networkId: 0,
        fetcher: provider,
        submitter: provider,
        key: { type: "mnemonic", words: MeshWallet.brew() },
      });
      await w.init();
      return w.getChangeAddress();
    };
    [shop, outsider, treasury] = await Promise.all([plain(), plain(), plain()]);
    // wait for the faucet's UTxOs to be indexed
    await waitUntil(provider, Date.now());
  }, 300_000);

  it("creates and funds a vault (settings launch, wallet mint, deposit)", async () => {
    deployment = await createVault(
      owner.input,
      {
        agentAddress: agent.address,
        policy: { ...POLICY_BASE, allowedRecipients: [shop] },
        treasuryAddress: treasury,
        applyDelay: 0,
        fundLovelace: 200 * ADA,
      },
      (built) => submit(owner, built),
    );
    const state = await readVaultState(provider, deployment);
    expect(state.balance).toBeGreaterThanOrEqual(BigInt(200 * ADA));
    expect(state.agentActive).toBe(true);
    expect(state.accrued).toBe(0n);
    // the agent's own address is not on the allow list
    expect(deriveVault(deployment).allowedAddresses).not.toContain(agent.address);
  }, 600_000);

  it("lets the agent pay an allowed recipient; the vault pays the network fee", async () => {
    const before = await readVaultState(provider, deployment);
    const agentBefore = await lovelaceAt(agent.address);
    const pay = await buildAgentPay(agent.input, deployment, shop, 10 * ADA);
    await submit(agent, pay.built, deriveVault(deployment).wallet.address);
    feeInline = pay.built.fee;
    console.info(`[fee] agent payment, scripts inline: ${feeInline} lovelace`);

    expect(await lovelaceAt(shop)).toBe(BigInt(10 * ADA));
    const after = await readVaultState(provider, deployment);
    // balance fell by payout + network fee, exactly what the datum counts
    expect(before.balance - after.balance).toBe(pay.txSpend);
    expect(pay.txSpend).toBe(BigInt(10 * ADA) + pay.built.fee);
    expect(after.raw.accSpend).toBe(Number(pay.txSpend));
    expect(after.accrued).toBe(BigInt(pay.nextState.accrued));
    expect(after.accrued).toBeGreaterThan(0n);
    expect(pay.settled).toBe(0n);
    // the agent spent nothing of its own
    expect(await lovelaceAt(agent.address)).toBe(agentBefore);
  }, 300_000);

  it("publishes the five scripts as reference scripts without changing the vault", async () => {
    const before = deriveVault(deployment);
    const ownerBefore = await lovelaceAt(owner.address);
    deployment = await publishReferenceScripts(owner.input, deployment, (built) => submit(owner, built));
    const after = deriveVault(deployment);
    expect(after.wallet.hash).toBe(before.wallet.hash);
    expect(after.spenderHashes).toEqual(before.spenderHashes);
    expect(after.settings.hash).toBe(before.settings.hash);

    const refs = deployment.referenceScripts!;
    const locked = await lovelaceAt(referenceScriptsAddress(deriveVault(deployment).deployment.ownerKeyHash, 0));
    expect(Object.keys(refs)).toHaveLength(5);
    expect(locked).toBeGreaterThan(0n);
    // the owner paid for it (a refundable deposit: Close returns it)
    expect(ownerBefore - (await lovelaceAt(owner.address))).toBeGreaterThanOrEqual(locked);
    refDeposit = locked;
    console.info(`[refs] ${locked} lovelace locked in 5 reference-script UTxOs`);
  }, 600_000);

  it("pays with reference scripts for a much lower network fee", async () => {
    const before = await readVaultState(provider, deployment);
    const pay = await buildAgentPay(agent.input, deployment, shop, 2 * ADA);
    const txHash = await submit(agent, pay.built, deriveVault(deployment).wallet.address);
    await waitForVaultUtxo(provider, deployment, txHash);
    const feeRefs = pay.built.fee;
    console.info(`[fee] agent payment, reference scripts: ${feeRefs} lovelace (was ${feeInline})`);
    expect(feeRefs).toBeLessThan(feeInline);
    // script execution costs the same either way; only the script bytes are cheaper
    expect(feeRefs).toBeLessThan((feeInline * 7n) / 10n);
    const after = await readVaultState(provider, deployment);
    expect(before.balance - after.balance).toBe(pay.txSpend);
  }, 300_000);

  it("rejects a payment to a recipient that is not allowed", async () => {
    await expectScriptRejection(
      () => buildAgentPay(agent.input, deployment, outsider, 2 * ADA),
      "non-allowed recipient",
    );
  }, 120_000);

  it("rejects a payment to the agent's own address", async () => {
    await expectScriptRejection(
      () => buildAgentPay(agent.input, deployment, agent.address, 2 * ADA),
      "payout to the agent",
    );
  }, 120_000);

  it("rejects a payment over the period budget", async () => {
    // the vault holds enough; only the budget (50 ADA / period, ~11 spent) is exceeded
    await expectScriptRejection(
      () => buildAgentPay(agent.input, deployment, shop, 45 * ADA),
      "over budget",
    );
  }, 120_000);

  it("rejects a network fee above the fee cap", async () => {
    const vault = deriveVault(deployment);
    const [walletUtxo, settingsUtxo] = await Promise.all([
      findWalletUtxo(provider, vault),
      findSettingsUtxo(provider, vault),
    ]);
    const builder = new TxBuilder({ network: agent.input.network, provider });
    const validFrom = slotStart(builder, await chainTime(provider));
    const validUntil = slotStart(
      builder,
      Math.min(validFrom + 300_000, periodEnd(validFrom, deployment.policy.intervalMs)),
    );
    const fee = BigInt(POLICY_BASE.maxNetworkFee) + BigInt(ADA);
    const plan = agentPayParts({
      vault,
      walletUtxo: walletUtxo!,
      settingsUtxo: settingsUtxo!,
      state: decodeVaultDatum(vault, walletUtxo!.output.plutusData!),
      recipient: shop,
      lovelace: 2 * ADA,
      networkFee: fee,
      validFrom,
      validUntil,
    });
    await expectScriptRejection(
      () => builder.build(plan.parts, { payer: agent.wallet, fee }),
      "fee above the cap",
    );
    // the same payment with a legitimate fee is fine: only the cap was at fault
    const ok = await buildAgentPay(agent.input, deployment, shop, 2 * ADA);
    expect(ok.built.fee).toBeLessThanOrEqual(BigInt(POLICY_BASE.maxNetworkFee));
  }, 120_000);

  it("rejects a payment that skips the protocol-fee settlement", async () => {
    const vault = deriveVault(deployment);
    const [walletUtxo, settingsUtxo] = await Promise.all([
      findWalletUtxo(provider, vault),
      findSettingsUtxo(provider, vault),
    ]);
    const state = decodeVaultDatum(vault, walletUtxo!.output.plutusData!);
    // accrued is ~1.1 ADA: 10 ADA more at 10% would push it past the 2 ADA cap
    const control = await buildAgentPay(agent.input, deployment, shop, 10 * ADA);
    expect(control.settled, "the honest payment must settle").toBeGreaterThan(0n);

    const builder = new TxBuilder({ network: agent.input.network, provider });
    const validFrom = slotStart(builder, await chainTime(provider));
    const validUntil = slotStart(
      builder,
      Math.min(validFrom + 300_000, periodEnd(validFrom, deployment.policy.intervalMs)),
    );
    const fee = control.built.fee;
    const plan = agentPayParts({
      vault,
      walletUtxo: walletUtxo!,
      settingsUtxo: settingsUtxo!,
      state,
      recipient: shop,
      lovelace: 10 * ADA,
      networkFee: fee,
      validFrom,
      validUntil,
      testOnly: { skipSettlement: true },
    });
    expect(plan.settled).toBe(0n);
    expect(plan.nextState.accrued).toBeGreaterThan(POLICY_BASE.maxAccrued);
    await expectScriptRejection(
      () => builder.build(plan.parts, { payer: agent.wallet, fee }),
      "payment without the treasury settlement",
    );
  }, 120_000);

  it("settles the accrued fee to the treasury once it passes the cap", async () => {
    // accrued is ~1.1 ADA now: this payment would push it past 2 ADA
    const before = await readVaultState(provider, deployment);
    expect(before.accrued).toBeLessThan(BigInt(POLICY_BASE.maxAccrued));
    const pay = await buildAgentPay(agent.input, deployment, shop, 10 * ADA);
    expect(pay.settled).toBeGreaterThan(0n);
    await submit(agent, pay.built, deriveVault(deployment).wallet.address);

    expect(await lovelaceAt(treasury)).toBe(pay.settled);
    const after = await readVaultState(provider, deployment);
    expect(after.accrued).toBe(0n);
    expect(after.raw.accrued).toBe(0);
  }, 300_000);

  it("revokes the agent; its next payment is rejected", async () => {
    const proposal = await buildRevokeAgent(owner.input, deployment);
    await submit(owner, proposal.built, deriveVault(deployment).settings.address);
    await waitUntil(provider, proposal.applyAfter + 2_000);
    const apply = await buildApplyRevoke(owner.input, deployment);
    await submit(owner, apply, deriveVault(deployment).settings.address);

    const state = await readVaultState(provider, deployment);
    expect(state.agentActive).toBe(false);
    expect(state.members).toEqual([deriveVault(deployment).deployment.ownerKeyHash]);

    await expectScriptRejection(
      () => buildAgentPay(agent.input, deployment, shop, 2 * ADA),
      "payment by a revoked agent",
    );
  }, 600_000);

  it("closes the vault and returns the funds to the owner", async () => {
    const vault = deriveVault(deployment);
    const before = await readVaultState(provider, deployment);
    const ownerBefore = await lovelaceAt(owner.address);
    const close = await buildClose(owner.input, deployment);
    await submit(owner, close);

    expect(await findWalletUtxo(provider, vault)).toBeUndefined();
    expect(await lovelaceAt(vault.wallet.address)).toBe(0n);
    // the owner got the vault's balance and the reference-script deposit back
    // (less the close fee, plus the refunded stake deposits)
    expect(await lovelaceAt(owner.address)).toBeGreaterThan(
      ownerBefore + before.balance + refDeposit - BigInt(2 * ADA),
    );
    expect(await lovelaceAt(referenceScriptsAddress(vault.deployment.ownerKeyHash, 0))).toBe(0n);
  }, 300_000);
});
