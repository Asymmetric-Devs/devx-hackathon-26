import type { AddressInfo } from "node:net";
import { pubKeyAddress, serializeAddressObj } from "@meshsdk/core";
import { afterEach, describe, expect, it } from "vitest";

import { DEFAULT_TREASURY_ADDRESS, type VaultDeployment, type VaultProvider } from "../vault.js";
import { createChatService, type GenerateFn } from "./agent.js";
import { verifyVault } from "./bind.js";
import { RateLimiter } from "./limits.js";
import { ownerMemoryStorage, OwnerSessionStore, SUGGESTED_POLICY, visitorOfOwner } from "./owner-sessions.js";
import { createChatServer } from "./server.js";
import { AgentFloatError, createTools, type VaultOps } from "./tools.js";
import { Mutex, PaymentCap } from "./limits.js";
import { memoryStorage, VaultPool } from "./visitors.js";

const hash = (c: string) => c.repeat(56);
const addr = (c: string) => serializeAddressObj(pubKeyAddress(hash(c), undefined, false), 0);
const OWNER = addr("a");
const AGENT = addr("b");
const OTHER_AGENT = addr("d");
const SUPPLIER = addr("c");

const deployment = (over: Partial<VaultDeployment> = {}): VaultDeployment => ({
  settingsSeed: { txHash: "00".repeat(32), outputIndex: 0 },
  walletSeed: { txHash: "11".repeat(32), outputIndex: 1 },
  ownerKeyHash: hash("a"),
  agentAddress: AGENT,
  policy: { budgetLovelace: 20_000_000, intervalMs: 86_400_000, allowedRecipients: [SUPPLIER], maxNetworkFee: 2_000_000, feeBps: 50, maxAccrued: 3_000_000 },
  treasuryAddress: DEFAULT_TREASURY_ADDRESS,
  networkId: 0,
  applyDelay: 0,
  ...over,
});

const provider = {} as VaultProvider;
const verify = (raw: unknown, over: { members?: string[]; supplier?: string; readFails?: boolean } = {}) =>
  verifyVault({
    provider,
    networkId: 0,
    agentAddress: AGENT,
    supplier: over.supplier ?? SUPPLIER,
    raw,
    readState: async () => {
      if (over.readFails) throw new Error("Vault not found on chain");
      return { members: over.members ?? [hash("b")] };
    },
  });

describe("bind verification", () => {
  it("accepts a vault whose signer is the session agent and that allows the supplier", async () => {
    const d = deployment();
    expect(await verify(d)).toEqual({ ok: true, deployment: d });
  });
  it("rejects garbage and the wrong network", async () => {
    expect((await verify({ nope: 1 })).ok).toBe(false);
    expect((await verify(null)).ok).toBe(false);
    const r = await verify(deployment({ networkId: 1 }));
    expect(r).toMatchObject({ ok: false });
  });
  it("rejects a vault that names a different agent", async () => {
    const r = await verify(deployment({ agentAddress: OTHER_AGENT }), { members: [hash("d")] });
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/different agent/) });
  });
  it("rejects a vault whose on-chain signer is another key, even if it names this agent", async () => {
    const r = await verify(deployment(), { members: [hash("d")] });
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/signer/) });
  });
  it("rejects a vault that does not allow the supplier", async () => {
    const r = await verify(deployment({ policy: { ...deployment().policy, allowedRecipients: [OTHER_AGENT] } }));
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/supplier/) });
  });
  it("rejects a vault that is not on chain", async () => {
    expect(await verify(deployment(), { readFails: true })).toMatchObject({ ok: false, message: expect.stringMatching(/not found/) });
  });
});

describe("owner session lifecycle", () => {
  const make = (maxLive = 5, now = () => 1000) => {
    let n = 0;
    const storage = ownerMemoryStorage();
    const store = new OwnerSessionStore({
      storage,
      maxLive,
      now,
      newAgent: async () => ({ mnemonic: ["w" + ++n], address: `agent${n}` }),
    });
    return { store, storage };
  };

  it("awaiting vault, then bound, and the agent key is its own", async () => {
    const { store } = make();
    const s = (await store.create()) as Exclude<Awaited<ReturnType<typeof store.create>>, "full">;
    expect(s.deployment).toBeUndefined();
    expect(visitorOfOwner(s)).toBeNull();
    store.bind(s.token, deployment());
    const v = visitorOfOwner(store.get(s.token)!)!;
    expect(v.id).toBe(`${"11".repeat(32)}#1`);
    expect(v.agentMnemonic).toEqual(s.agentMnemonic);
    const s2 = (await store.create()) as { agentAddress: string };
    expect(s2.agentAddress).not.toBe(s.agentAddress);
  });

  it("caps live sessions and survives a restart", async () => {
    const { store, storage } = make(1);
    const s = (await store.create()) as { token: string };
    expect(await store.create()).toBe("full");
    const again = new OwnerSessionStore({ storage, maxLive: 5, newAgent: async () => ({ mnemonic: [], address: "x" }) });
    expect(again.get(s.token)).toBeDefined();
  });

  it("expires idle sessions and forgets their keys", async () => {
    let t = 0;
    const { store } = make(5, () => t);
    const a = (await store.create()) as { token: string };
    t = 5000;
    const b = (await store.create()) as { token: string };
    t = 6000;
    expect(store.expireIdle(2000)).toBe(1);
    expect(store.get(a.token)).toBeUndefined();
    expect(store.get(b.token)).toBeDefined();
  });
});

describe("agent float", () => {
  it("pay reports a clear error and moves no money when the float is too small", async () => {
    const ops: VaultOps = {
      networkId: 0,
      status: async () => { throw new Error("unused"); },
      pay: async () => { throw new AgentFloatError(0); },
      explain: () => ({ rule: "unknown", reason: "x" }),
    };
    const actions: never[] = [];
    const [pay] = createTools({ ops, mutex: new Mutex(), cap: new PaymentCap(5, 1000), actions });
    const out = await pay!.run({ recipient: SUPPLIER, amount_ada: 1 });
    expect(out).toMatch(/too little ADA/);
    expect(out).toMatch(/No money moved/);
    expect(actions).toHaveLength(0);
  });
});

describe("http: owner sessions beside the pool", () => {
  const servers: { close(): void }[] = [];
  afterEach(() => servers.splice(0).forEach((s) => s.close()));

  async function start(opts: { pool?: boolean; verifyOk?: boolean; sess?: RateLimiter } = {}) {
    let n = 0;
    const owners = new OwnerSessionStore({ storage: ownerMemoryStorage(), maxLive: 5, newAgent: async () => ({ mnemonic: ["k"], address: `agent${++n}` }) });
    const storage = memoryStorage();
    const pool = opts.pool === false ? undefined : new VaultPool({ storage, create: () => new Promise(() => undefined), size: 0, maxLive: 5 });
    const generate: GenerateFn = async () => ({ content: { role: "model", parts: [] }, text: "hi", calls: [], blocked: false });
    const server = createChatServer({
      service: createChatService({ generate: () => generate, opsFor: () => ({ networkId: 0, status: async () => { throw new Error("x"); }, pay: async () => ({ txHash: "ab" }), explain: () => ({ rule: "unknown", reason: "" }) }) }),
      pool,
      owners,
      verify: async (_s, raw) => (opts.verifyOk === false ? { ok: false, message: "The vault's signer is not this session's agent key." } : { ok: true, deployment: raw as VaultDeployment }),
      sweep: async () => ({ status: "vault_open" }),
      supplierAddress: SUPPLIER,
      policy: SUGGESTED_POLICY,
      describe: async () => ({ address: "addr_test1vault", supplier: SUPPLIER, budgetAda: 20, usedAda: 0, remainingAda: 20, balanceAda: 25, periodEndsAt: "x", feeCapAda: 2, accruedFeeAda: 0 }),
      network: "preprod",
      allowedOrigins: [],
      chatLimiter: new RateLimiter(100, 1000),
      sessionLimiter: opts.sess ?? new RateLimiter(100, 1000),
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    servers.push(server);
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  const post = (url: string, path: string, body: unknown) =>
    fetch(`${url}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const msgs = [{ role: "user", content: "hi" }];

  it("creates an awaiting session with the agent address and the suggested policy, no keys", async () => {
    const url = await start();
    const res = await post(url, "/session", { kind: "owner" });
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, any>;
    expect(body).toMatchObject({ kind: "owner", status: "awaiting_vault", agentAddress: "agent1", supplierAddress: SUPPLIER });
    expect(body.policy).toEqual(SUGGESTED_POLICY);
    expect(JSON.stringify(body)).not.toMatch(/mnemonic|"k"/);
    const again = await (await fetch(`${url}/session/${body.token}`)).json();
    expect(again).toMatchObject({ status: "awaiting_vault" });
  });

  it("chat is refused until the vault is bound, then works and the state restores", async () => {
    const url = await start();
    const { token } = (await (await post(url, "/session", { kind: "owner" })).json()) as { token: string };
    const early = await post(url, "/chat", { token, messages: msgs });
    expect(early.status).toBe(409);
    expect(await early.json()).toMatchObject({ error: "awaiting_vault" });
    const bound = await post(url, `/session/${token}/vault`, { deployment: deployment() });
    expect(bound.status).toBe(200);
    expect(await bound.json()).toMatchObject({ status: "ready", kind: "owner", address: "addr_test1vault" });
    expect((await post(url, "/chat", { token, messages: msgs })).status).toBe(200);
    expect(await (await fetch(`${url}/session/${token}`)).json()).toMatchObject({ status: "ready" });
    expect((await post(url, `/session/${token}/vault`, { deployment: deployment() })).status).toBe(409);
  });

  it("a failed verification binds nothing", async () => {
    const url = await start({ verifyOk: false });
    const { token } = (await (await post(url, "/session", { kind: "owner" })).json()) as { token: string };
    const res = await post(url, `/session/${token}/vault`, { deployment: deployment() });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "invalid_vault", message: expect.stringMatching(/agent key/) });
    expect((await post(url, "/chat", { token, messages: msgs })).status).toBe(409);
  });

  it("sweeping while the vault is open is refused", async () => {
    const url = await start();
    const { token } = (await (await post(url, "/session", { kind: "owner" })).json()) as { token: string };
    expect((await post(url, `/session/${token}/sweep`, { ownerAddress: OWNER })).status).toBe(409); // not bound yet
    await post(url, `/session/${token}/vault`, { deployment: deployment() });
    expect((await post(url, `/session/${token}/sweep`, { ownerAddress: OWNER })).status).toBe(409);
  });

  it("the per-IP session limit counts both kinds", async () => {
    const url = await start({ sess: new RateLimiter(2, 60_000) });
    expect((await post(url, "/session", { kind: "owner" })).status).toBe(201);
    expect((await post(url, "/session", { kind: "owner" })).status).toBe(201);
    expect((await post(url, "/session", {})).status).toBe(429);
  });

  it("without a sponsor, test vaults are unavailable with a reason and own-wallet still works", async () => {
    const url = await start({ pool: false });
    const health = (await (await fetch(`${url}/health`)).json()) as any;
    expect(health.options.testVault).toMatchObject({ available: false, reason: expect.any(String) });
    expect(health.options.ownWallet).toEqual({ available: true });
    expect(health.pool).toBeNull();
    const test = await post(url, "/session", {});
    expect(test.status).toBe(503);
    expect(await test.json()).toMatchObject({ error: "pool_unavailable" });
    expect((await post(url, "/session", { kind: "owner" })).status).toBe(201);
  });

  it("an unknown kind is a 400", async () => {
    expect((await post(await start(), "/session", { kind: "x" })).status).toBe(400);
  });
});
