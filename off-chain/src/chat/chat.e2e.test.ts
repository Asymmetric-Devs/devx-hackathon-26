import { MeshWallet } from "@meshsdk/core";
import { beforeAll, describe, expect, it } from "vitest";

import { buildClose, createVault, type VaultPolicy } from "../vault.js";
import { verifyVault } from "./bind.js";
import { sweepFloat } from "./ops.js";
import { ownerMemoryStorage, OwnerSessionStore, SUGGESTED_POLICY, lovelaceOf, visitorOfOwner } from "./owner-sessions.js";
import { createProvider, createWalletFromEnv, resolveNetwork, topupOnDevnet, waitForTx, waitUntil, type VaultEnv } from "../node.js";
import { Mutex, PaymentCap } from "./limits.js";
import { createProvisioner, DEFAULT_SPONSOR_CONFIG, visitorOps } from "./provisioner.js";
import { createTools } from "./tools.js";
import { VaultPool, memoryStorage, type Visitor } from "./visitors.js";

// Two paths, each with one accepted and one blocked payment through the pay
// tool handler (no LLM). Pool: a sponsored vault. Own wallet: a visitor wallet
// creates the vault for the server-issued agent, the server verifies and binds
// it, and after the close the agent float is swept back. Skipped without INDEXER_URL.

const INDEXER_URL = (process.env.INDEXER_URL ?? "").trim();
const ADMIN_URL = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();

describe.skipIf(INDEXER_URL === "")("visitor vault via the pool (Yaci devnet)", () => {
  let visitor: Visitor;
  let supplier: string;
  let attacker: string;
  let opsFor: ReturnType<typeof visitorOps>;

  beforeAll(async () => {
    const env: VaultEnv = {
      network: "preprod",
      networkId: 0,
      provider: { kind: "yaci", url: INDEXER_URL, adminUrl: ADMIN_URL },
      mnemonic: MeshWallet.brew() as string[],
      agentMnemonic: [],
      treasuryAddress: "",
    };
    const provider = createProvider(env.provider);
    const network = await resolveNetwork(env, provider);
    const { wallet } = await createWalletFromEnv(env, "owner", provider);
    const address = await wallet.getChangeAddress();
    await topupOnDevnet(provider, address, "1000");
    const plain = async () => {
      const w = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider, key: { type: "mnemonic", words: MeshWallet.brew() as string[] } });
      await w.init();
      return w.getChangeAddress();
    };
    [supplier, attacker] = await Promise.all([plain(), plain()]);
    await waitUntil(provider, Date.now());

    const provisioner = createProvisioner({
      provider,
      sponsor: { input: { provider, wallet, network }, address },
      networkId: 0,
      mutex: new Mutex(),
      config: { ...DEFAULT_SPONSOR_CONFIG(supplier, await plain()), applyDelay: 0 },
    });
    const pool = new VaultPool({ storage: memoryStorage(), create: provisioner.create, size: 1, maxLive: 5 });
    await pool.refill();
    const claim = pool.claim("e2e-token-aaaaaaaaaaaa");
    if (claim.status !== "ready") throw new Error("pool did not hand out a vault");
    visitor = claim.session.visitor;
    opsFor = visitorOps({ provider, network, networkId: 0 });
  }, 900_000);

  it("pays the supplier and blocks a stranger", async () => {
    const actions: any[] = [];
    const [pay] = createTools({ ops: opsFor(visitor), mutex: new Mutex(), cap: new PaymentCap(10, 60_000), actions });
    const ok = await pay!.run({ recipient: supplier, amount_ada: 2 });
    expect(ok).toMatch(/ACCEPTED/);
    const bad = await pay!.run({ recipient: attacker, amount_ada: 3 });
    expect(bad).toMatch(/BLOCKED/);
    expect(actions.map((a) => `${a.kind}:${a.status}`)).toEqual(["payment:accepted", "payment:blocked"]);
    expect(actions[1].rule).toBe("allowList");
  }, 600_000);
});

describe.skipIf(INDEXER_URL === "")("own-wallet vault (Yaci devnet)", () => {
  it("the visitor wallet creates and binds a vault; one payment accepted, one blocked; close and sweep", async () => {
    const env: VaultEnv = {
      network: "preprod",
      networkId: 0,
      provider: { kind: "yaci", url: INDEXER_URL, adminUrl: ADMIN_URL },
      mnemonic: MeshWallet.brew() as string[],
      agentMnemonic: [],
      treasuryAddress: "",
    };
    const provider = createProvider(env.provider);
    const network = await resolveNetwork(env, provider);
    // The visitor's own wallet (Lace in the browser).
    const { wallet: visitorWallet } = await createWalletFromEnv(env, "owner", provider);
    const visitorAddress = await visitorWallet.getChangeAddress();
    await topupOnDevnet(provider, visitorAddress, "1000");
    const plain = async () => {
      const w = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider, key: { type: "mnemonic", words: MeshWallet.brew() as string[] } });
      await w.init();
      return w.getChangeAddress();
    };
    const [supplier, attacker] = await Promise.all([plain(), plain()]);
    await waitUntil(provider, Date.now());

    // The server side: a session with its own agent key.
    const owners = new OwnerSessionStore({
      storage: ownerMemoryStorage(),
      maxLive: 5,
      newAgent: async () => {
        const mnemonic = MeshWallet.brew() as string[];
        const w = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider, key: { type: "mnemonic", words: mnemonic } });
        await w.init();
        return { mnemonic, address: await w.getChangeAddress() };
      },
    });
    const session = await owners.create();
    if (session === "full") throw new Error("no session");

    // The browser side: create the vault with the visitor wallet and the server's agent address.
    const input = { provider, wallet: visitorWallet, network };
    const policy: VaultPolicy = {
      budgetLovelace: lovelaceOf(SUGGESTED_POLICY.budgetAda),
      intervalMs: 24 * 3600 * 1000,
      allowedRecipients: [supplier],
      maxNetworkFee: lovelaceOf(SUGGESTED_POLICY.maxNetworkFeeAda),
      feeBps: 50,
      maxAccrued: 3_000_000,
    };
    const sign = async (built: { sign(): Promise<unknown>; submit(): Promise<unknown>; txHash: string }) => {
      await built.sign();
      await built.submit();
      await waitForTx(provider, built.txHash, visitorAddress);
      return built.txHash;
    };
    const deployment = await createVault(
      input,
      {
        agentAddress: session.agentAddress,
        policy,
        treasuryAddress: await plain(),
        applyDelay: 0,
        agentFloatLovelace: lovelaceOf(SUGGESTED_POLICY.agentFloatAda),
        fundLovelace: lovelaceOf(SUGGESTED_POLICY.fundAda),
      },
      (built) => sign(built),
    );

    // Binding verifies against the chain: a different agent is refused, this one accepted.
    const wrong = await verifyVault({ provider, networkId: 0, agentAddress: await plain(), supplier, raw: deployment });
    expect(wrong.ok).toBe(false);
    const check = await verifyVault({ provider, networkId: 0, agentAddress: session.agentAddress, supplier, raw: deployment });
    expect(check.ok).toBe(true);
    owners.bind(session.token, deployment);

    const visitor = visitorOfOwner(owners.get(session.token)!)!;
    const opsFor = visitorOps({ provider, network, networkId: 0 });
    const actions: any[] = [];
    const [pay] = createTools({ ops: opsFor(visitor), mutex: new Mutex(), cap: new PaymentCap(10, 60_000), actions });
    expect(await pay!.run({ recipient: supplier, amount_ada: 2 })).toMatch(/ACCEPTED/);
    expect(await pay!.run({ recipient: attacker, amount_ada: 3 })).toMatch(/BLOCKED/);
    expect(actions.map((a) => `${a.kind}:${a.status}`)).toEqual(["payment:accepted", "payment:blocked"]);

    // Close with the visitor wallet, then the agent's float goes back to the visitor.
    const args = { provider, networkId: 0 as const, mnemonic: session.agentMnemonic, deployment, ownerAddress: visitorAddress };
    expect((await sweepFloat(args)).status).toBe("vault_open");
    await sign(await buildClose(input, deployment));
    expect((await sweepFloat({ ...args, ownerAddress: attacker })).status).toBe("wrong_owner");
    expect((await sweepFloat(args)).status).toBe("swept");
  }, 900_000);
});
