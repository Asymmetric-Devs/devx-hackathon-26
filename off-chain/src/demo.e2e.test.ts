import { MeshWallet, type BuiltTx } from "@meshsdk/core";
import { beforeAll, describe, expect, it } from "vitest";

import { runDemo } from "./demo.js";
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
import { createVault, readVaultState, type VaultDeployment, type VaultTxInput } from "./vault.js";

// The demo agent against a Yaci devnet (skipped without INDEXER_URL, like
// vault.e2e.test.ts): honest purchases land, the compromised-agent attempt and
// the overspend attempt are blocked, and the run ends cleanly with a summary.

const INDEXER_URL = (process.env.INDEXER_URL ?? "").trim();
const ADMIN_URL = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const ADA = 1_000_000;

describe.skipIf(INDEXER_URL === "")("demo agent (Yaci devnet)", () => {
  let provider: ChainProvider;
  let deployment: VaultDeployment;
  let agent: { input: VaultTxInput };
  let shop: string;
  let attacker: string;

  const plainAddress = async () => {
    const w = new MeshWallet({
      networkId: 0,
      fetcher: provider,
      submitter: provider,
      key: { type: "mnemonic", words: MeshWallet.brew() as string[] },
    });
    await w.init();
    return w.getChangeAddress();
  };

  beforeAll(async () => {
    const env: VaultEnv = {
      network: "preprod",
      networkId: 0,
      provider: { kind: "yaci", url: INDEXER_URL, adminUrl: ADMIN_URL },
      mnemonic: MeshWallet.brew() as string[],
      agentMnemonic: MeshWallet.brew() as string[],
      treasuryAddress: "",
    };
    provider = createProvider(env.provider);
    const network = await resolveNetwork(env, provider);
    const owner = await createWalletFromEnv(env, "owner", provider);
    const agentW = await createWalletFromEnv(env, "agent", provider);
    const ownerAddress = await owner.wallet.getChangeAddress();
    const agentAddress = await agentW.wallet.getChangeAddress();
    await topupOnDevnet(provider, ownerAddress, "1000");
    await topupOnDevnet(provider, agentAddress, "20");
    [shop, attacker] = await Promise.all([plainAddress(), plainAddress()]);
    await waitUntil(provider, Date.now());

    deployment = await createVault(
      { provider, wallet: owner.wallet, network },
      {
        agentAddress,
        policy: {
          budgetLovelace: 30 * ADA,
          intervalMs: 24 * 3600 * 1000,
          allowedRecipients: [shop],
          maxNetworkFee: 2 * ADA,
          feeBps: 100,
          maxAccrued: 2 * ADA,
        },
        treasuryAddress: await plainAddress(),
        applyDelay: 0,
        fundLovelace: 100 * ADA,
      },
      async (built: BuiltTx) => {
        await built.sign();
        await built.submit();
        await waitForTx(provider, built.txHash, ownerAddress);
        return built.txHash;
      },
    );
    agent = { input: { provider, wallet: agentW.wallet, network } };
  }, 600_000);

  it("pays the supplier, blocks the attack and the overspend, and summarizes", async () => {
    const lines: string[] = [];
    const summary = await runDemo(
      { steps: 5, intervalMs: 0, attackAt: 3, overspend: true },
      {
        input: agent.input,
        provider,
        deployment,
        attackerAddress: attacker,
        log: (l) => lines.push(l),
        color: false,
        sleep: async () => {},
      },
    );
    console.info(lines.join("\n"));

    expect(summary.payments).toBe(3);
    expect(summary.blocked).toBe(2);
    expect(summary.blockedRules).toEqual(["allowList", "periodLimit"]);
    expect(summary.paidLovelace).toBeGreaterThanOrEqual(3 * ADA);
    expect(summary.paidLovelace).toBeLessThanOrEqual(9 * ADA);

    const lovelaceAt = async (address: string) =>
      (await provider.fetchAddressUTxOs(address)).reduce(
        (sum, u) => sum + BigInt(u.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0"),
        0n,
      );
    expect(await lovelaceAt(shop)).toBe(BigInt(summary.paidLovelace));
    expect(await lovelaceAt(attacker)).toBe(0n);
    expect((await readVaultState(provider, deployment)).agentActive).toBe(true);
    expect(lines.some((l) => l.includes("BLOCKED BY CARDANO"))).toBe(true);
    expect(lines[lines.length - 1]).toMatch(/blocked 2 attacks/);
  }, 600_000);
});
