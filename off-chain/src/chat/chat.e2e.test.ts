import { MeshWallet } from "@meshsdk/core";
import { beforeAll, describe, expect, it } from "vitest";

import { createProvider, createWalletFromEnv, resolveNetwork, topupOnDevnet, waitUntil, type VaultEnv } from "../node.js";
import { Mutex, PaymentCap } from "./limits.js";
import { createProvisioner, DEFAULT_SPONSOR_CONFIG, visitorOps } from "./provisioner.js";
import { createTools } from "./tools.js";
import { VaultPool, memoryStorage, type Visitor } from "./visitors.js";

// A visitor vault created through the pool, then one accepted and one blocked
// payment through the pay tool handler (no LLM). Skipped without INDEXER_URL.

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
