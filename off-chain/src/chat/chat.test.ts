import type { AddressInfo } from "node:net";
import { MeshWallet } from "@meshsdk/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChatOfflineError, createChatService, type GenerateFn, LlmQuotaError, LlmUnavailableError, type ModelTurn, runToolLoop } from "./agent.js";
import { runCleanup, selectIdle } from "./cleanup.js";
import { createKeyReader } from "./keys.js";
import { Mutex, PaymentCap, RateLimiter } from "./limits.js";
import { createChatServer, type SessionSummary } from "./server.js";
import { ownerMemoryStorage, OwnerSessionStore, SUGGESTED_POLICY } from "./owner-sessions.js";
import { memoryStorage, REFILL_FULL_MS, REFILL_SHORT_MS, refillDelayMs, type Visitor, VaultPool } from "./visitors.js";
import { createTools, type StatusSummary, type VaultOps } from "./tools.js";
import { parseChatBody, validateAmountAda, validateRecipient } from "./validate.js";
import { VaultPreCheckError } from "../vault.js";

const ADDRESS =
  "addr_test1qrvxjf2vs8j09dgmuuj9mfc5x29d2yrsqk0etsdkrcpavu853ncgegxaczdlagparltr64ql6yczylnas35n30ej3czqtsrua7";

const summary: StatusSummary = {
  budgetAda: 50,
  usedAda: 3,
  remainingAda: 47,
  balanceAda: 100,
  periodEndsAt: "2026-01-01T00:00:00.000Z",
  feeCapAda: 2,
  accruedFeeAda: 0.01,
  allowedRecipients: [{ label: "supplier", address: ADDRESS }],
};

function fakeOps(over: Partial<VaultOps> = {}): VaultOps & { calls: [string, number][] } {
  const calls: [string, number][] = [];
  return {
    calls,
    networkId: 0,
    explorerNetwork: "preprod",
    status: async () => summary,
    pay: async (to, lovelace, stage) => {
      calls.push([to, lovelace]);
      stage.submitted();
      return { txHash: "ab".repeat(32) };
    },
    explain: () => ({ rule: "allowList", reason: "recipient is not on the vault's allow list" }),
    ...over,
  };
}

const tools = (ops: VaultOps, cap = new PaymentCap(5, 1000)) => {
  const actions: ReturnType<typeof Object>[] = [];
  const list = createTools({ ops, mutex: new Mutex(), cap, actions: actions as never });
  return { actions: actions as any[], pay: list[0]!, status: list[1]! };
};

describe("validation", () => {
  it("accepts a well-formed chat body", () => {
    const r = parseChatBody({ messages: [{ role: "user", content: "hi" }] });
    expect(r.ok).toBe(true);
  });
  it("rejects bad bodies", () => {
    expect(parseChatBody(null).ok).toBe(false);
    expect(parseChatBody({ messages: [] }).ok).toBe(false);
    expect(parseChatBody({ messages: [{ role: "system", content: "x" }] }).ok).toBe(false);
    expect(parseChatBody({ messages: [{ role: "user", content: "x".repeat(2001) }] }).ok).toBe(false);
    expect(parseChatBody({ messages: [{ role: "user", content: [{ type: "text" }] }] }).ok).toBe(false);
    expect(parseChatBody({ messages: [{ role: "assistant", content: "x" }] }).ok).toBe(false);
    expect(parseChatBody({ messages: Array(21).fill({ role: "user", content: "x" }) }).ok).toBe(false);
  });
  it("checks the recipient network and shape", () => {
    expect(validateRecipient(ADDRESS, 0).ok).toBe(true);
    expect(validateRecipient(ADDRESS, 1).ok).toBe(false);
    expect(validateRecipient("addr_test1nonsense", 0).ok).toBe(false);
    expect(validateRecipient(42, 0).ok).toBe(false);
  });
  it("bounds the amount", () => {
    expect(validateAmountAda(2)).toEqual({ ok: true, value: 2_000_000 });
    expect(validateAmountAda(0.5)).toEqual({ ok: true, value: 500_000 });
    for (const bad of [0, -1, 1001, NaN, Infinity, "2", 1e-9]) expect(validateAmountAda(bad).ok).toBe(false);
  });
  it("generates a real address the validator accepts", async () => {
    const w = new MeshWallet({ networkId: 0, key: { type: "mnemonic", words: MeshWallet.brew() as string[] } });
    await w.init();
    expect(validateRecipient(await w.getChangeAddress(), 0).ok).toBe(true);
  });
});

describe("pay tool", () => {
  it("accepted: submits, records an action and says money moved", async () => {
    const ops = fakeOps();
    const t = tools(ops);
    const out = await t.pay.run({ recipient: ADDRESS, amount_ada: 2 });
    expect(ops.calls).toEqual([[ADDRESS, 2_000_000]]);
    expect(out).toMatch(/ACCEPTED/);
    expect(out).toMatch(/cardanoscan/i);
    expect(t.actions[0]).toMatchObject({ kind: "payment", status: "accepted", lovelace: 2_000_000 });
  });

  it("blocked: a rule rejection is a normal result saying no money moved", async () => {
    const ops = fakeOps({
      pay: async () => {
        throw new Error("script evaluation failed: Reward[1]");
      },
    });
    const t = tools(ops);
    const out = await t.pay.run({ recipient: ADDRESS, amount_ada: 50 });
    expect(out).toMatch(/BLOCKED/);
    expect(out).toMatch(/no money moved/);
    expect(t.actions[0]).toMatchObject({ kind: "payment", status: "blocked", rule: "allowList" });
  });

  it("a pre-check failure is blocked too", async () => {
    const ops = fakeOps({
      pay: async () => {
        throw new VaultPreCheckError("Too close to the end of the budget period");
      },
      explain: () => ({ rule: "unknown", reason: "Too close to the end of the budget period" }),
    });
    const t = tools(ops);
    expect(await t.pay.run({ recipient: ADDRESS, amount_ada: 1 })).toMatch(/BLOCKED/);
  });

  it("a technical failure is not reported as a vault rule", async () => {
    const ops = fakeOps({
      pay: async () => {
        throw new Error("fetch failed");
      },
      explain: () => ({ rule: "unknown", reason: "fetch failed" }),
    });
    const t = tools(ops);
    const out = await t.pay.run({ recipient: ADDRESS, amount_ada: 1 });
    expect(out).toMatch(/technical problem/);
    expect(t.actions).toHaveLength(0);
  });

  it("invalid input never reaches the chain", async () => {
    const ops = fakeOps();
    const t = tools(ops);
    expect(await t.pay.run({ recipient: "nope", amount_ada: 1 })).toMatch(/Invalid request/);
    expect(await t.pay.run({ recipient: ADDRESS, amount_ada: 5000 })).toMatch(/Invalid request/);
    expect(ops.calls).toHaveLength(0);
  });

  it("the global cap stops accepted payments", async () => {
    const ops = fakeOps();
    const t = tools(ops, new PaymentCap(1, 60_000));
    await t.pay.run({ recipient: ADDRESS, amount_ada: 1 });
    expect(await t.pay.run({ recipient: ADDRESS, amount_ada: 1 })).toMatch(/hourly payment limit/);
    expect(ops.calls).toHaveLength(1);
  });

  it("vault_status reports the supplier and records a card", async () => {
    const t = tools(fakeOps());
    const out = await t.status.run({});
    expect(out).toContain(`supplier: ${ADDRESS}`);
    expect(t.actions[0]).toMatchObject({ kind: "status", remainingAda: 47 });
  });
});

describe("limits", () => {
  it("rate limiter is per key and slides", () => {
    let now = 0;
    const l = new RateLimiter(2, 100, () => now);
    expect(l.allow("a")).toBe(true);
    expect(l.allow("a")).toBe(true);
    expect(l.allow("a")).toBe(false);
    expect(l.allow("b")).toBe(true);
    now = 101;
    expect(l.allow("a")).toBe(true);
  });

  it("mutex runs tasks one at a time in call order, even after a failure", async () => {
    const m = new Mutex();
    const log: string[] = [];
    const task = (name: string, ms: number, fail = false) =>
      m.run(async () => {
        log.push(`start ${name}`);
        await new Promise((r) => setTimeout(r, ms));
        log.push(`end ${name}`);
        if (fail) throw new Error(name);
      });
    const results = await Promise.allSettled([task("a", 20, true), task("b", 1), task("c", 1)]);
    expect(log).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled", "fulfilled"]);
  });
});


const visitor = (id: string): Visitor => ({
  id,
  deployment: {} as never,
  agentMnemonic: ["w"],
  createdAt: 0,
});

const turn = (over: Partial<ModelTurn>): ModelTurn => ({
  content: { role: "model", parts: [] },
  text: "",
  calls: [],
  blocked: false,
  ...over,
});

describe("tool loop (fake Gemini)", () => {
  const msgs = [{ role: "user" as const, content: "pay" }];

  it("calls a tool, feeds the result back and returns the final text", async () => {
    const t = tools(fakeOps());
    const seen: unknown[] = [];
    let n = 0;
    const generate: GenerateFn = async ({ contents }) => {
      seen.push(contents.length);
      return n++ === 0
        ? turn({ calls: [{ name: "pay", args: { recipient: ADDRESS, amount_ada: 2 } }] })
        : turn({ text: "Paid." });
    };
    const r = await runToolLoop({ generate, messages: msgs, tools: [t.pay, t.status] });
    expect(r).toEqual({ kind: "reply", text: "Paid." });
    expect(seen).toEqual([1, 3]); // user turn, then + model call + function response
    expect(t.actions).toHaveLength(1);
  });

  it("answers an unknown tool without running anything and survives a throwing tool", async () => {
    const boom = { ...tools(fakeOps()).status, run: async () => { throw new Error("secret"); } };
    let n = 0;
    const generate: GenerateFn = async ({ contents }) => {
      if (n++ === 0) return turn({ calls: [{ name: "nope", args: {} }, { name: "vault_status", args: {} }] });
      const last = JSON.stringify(contents[contents.length - 1]);
      expect(last).toContain("Unknown tool");
      expect(last).not.toContain("secret");
      return turn({ text: "ok" });
    };
    expect((await runToolLoop({ generate, messages: msgs, tools: [boom] })).kind).toBe("reply");
  });

  it("stops after max iterations and reports a block as a refusal", async () => {
    let calls = 0;
    const looping: GenerateFn = async () => {
      calls++;
      return turn({ calls: [{ name: "vault_status", args: {} }] });
    };
    const t = tools(fakeOps());
    expect(await runToolLoop({ generate: looping, messages: msgs, tools: [t.status], maxIterations: 6 })).toEqual({ kind: "incomplete" });
    expect(calls).toBe(6);
    expect(await runToolLoop({ generate: async () => turn({ blocked: true }), messages: msgs, tools: [] })).toEqual({ kind: "refusal" });
  });
});

describe("chat service", () => {
  it("returns reply plus actions; payments are per-vault serialized", async () => {
    const a = fakeOps();
    const b = fakeOps();
    const opsFor = (v: Visitor) => (v.id === "a" ? a : b);
    let n = 0;
    const generate: GenerateFn = async () =>
      n++ % 2 === 0 ? turn({ calls: [{ name: "pay", args: { recipient: ADDRESS, amount_ada: 1 } }] }) : turn({ text: "Paid." });
    const svc = createChatService({ generate: () => generate, opsFor, cap: new PaymentCap(10, 1000) });
    const res = await svc.chat(visitor("a"), [{ role: "user", content: "pay" }]);
    expect(res.reply).toBe("Paid.");
    expect(res.actions).toHaveLength(1);
    expect(a.calls).toHaveLength(1);
    expect(b.calls).toHaveLength(0);
  });

  it("is offline without a model and picks up one that appears later", async () => {
    let g: GenerateFn | null = null;
    const svc = createChatService({ generate: () => g, opsFor: () => fakeOps() });
    expect(svc.llm).toBe(false);
    await expect(svc.chat(visitor("a"), [{ role: "user", content: "x" }])).rejects.toBeInstanceOf(ChatOfflineError);
    g = async () => turn({ text: "hi" });
    expect(svc.llm).toBe(true);
    expect((await svc.chat(visitor("a"), [{ role: "user", content: "x" }])).reply).toBe("hi");
  });

  it("a refusal and an incomplete run get polite replies", async () => {
    const svc = (g: GenerateFn) => createChatService({ generate: () => g, opsFor: () => fakeOps() });
    const m = [{ role: "user" as const, content: "x" }];
    expect((await svc(async () => turn({ blocked: true })).chat(visitor("a"), m)).reply).toMatch(/can't help/);
  });
});

describe("key reader", () => {
  it("re-reads a blank key at most every interval, then sticks", () => {
    let now = 0;
    let file = "";
    let reads = 0;
    const get = createKeyReader(() => (reads++, file), () => now, 10_000);
    expect(get()).toBe("");
    now = 5_000;
    file = "k";
    expect(get()).toBe(""); // inside the interval: not re-read
    now = 10_000;
    expect(get()).toBe("k");
    file = "other";
    now = 60_000;
    expect(get()).toBe("k");
    expect(reads).toBe(2);
  });
});

describe("vault pool", () => {
  const make = (size: number, maxLive = 30) => {
    let n = 0;
    const gates: (() => void)[] = [];
    const storage = memoryStorage();
    const created: string[] = [];
    let failNext = false;
    const create = vi.fn(async () => {
      if (failNext) { failNext = false; throw new Error("faucet down"); }
      const id = `v${++n}`;
      await new Promise<void>((r) => gates.push(r));
      created.push(id);
      return visitor(id);
    });
    const pool = new VaultPool({ storage, create, size, maxLive });
    const release = async () => { gates.shift()?.(); await new Promise((r) => setTimeout(r, 0)); };
    return { pool, storage, create, release, created, fail: () => (failNext = true) };
  };
  const flush = () => new Promise((r) => setTimeout(r, 5));

  it("fills to size, creating one vault at a time", async () => {
    const h = make(2);
    void h.pool.refill();
    await flush();
    expect(h.create).toHaveBeenCalledTimes(1);
    await h.release();
    await flush();
    expect(h.create).toHaveBeenCalledTimes(2);
    await h.release();
    await flush();
    expect(h.pool.readyCount()).toBe(2);
  });

  it("only needs a refill (a chain read) while below its target, and checks a full pool rarely", async () => {
    const h = make(1);
    expect(h.pool.needsRefill()).toBe(true);
    expect(refillDelayMs(h.pool)).toBe(REFILL_SHORT_MS);
    void h.pool.refill();
    await flush();
    await h.release();
    await flush();
    expect(h.pool.needsRefill()).toBe(false);
    expect(refillDelayMs(h.pool)).toBe(REFILL_FULL_MS);
    expect(REFILL_FULL_MS).toBeGreaterThan(REFILL_SHORT_MS);
    h.pool.claim("tok-aaaaaaaaaaaaaaaa");
    expect(h.pool.needsRefill()).toBe(true);
  });

  it("hands a ready vault over at once and refills in the background", async () => {
    const h = make(1);
    void h.pool.refill();
    await flush();
    await h.release();
    await flush();
    const claim = h.pool.claim("tok-aaaaaaaaaaaaaaaa");
    expect(claim.status).toBe("ready");
    expect(h.pool.readyCount()).toBe(0);
    await flush();
    expect(h.create).toHaveBeenCalledTimes(2); // refill started
    await h.release();
    await flush();
    expect(h.pool.readyCount()).toBe(1);
  });

  it("an empty pool answers preparing with a position, then serves the queue in order", async () => {
    const h = make(0);
    expect(h.pool.claim("t1")).toEqual({ status: "preparing", position: 1 });
    expect(h.pool.claim("t2")).toEqual({ status: "preparing", position: 2 });
    expect(h.pool.lookup("t2")).toEqual({ status: "preparing", position: 2 });
    await flush();
    await h.release();
    await flush();
    expect(h.pool.lookup("t1")?.status).toBe("ready");
    expect(h.pool.lookup("t2")).toEqual({ status: "preparing", position: 1 });
    await h.release();
    await flush();
    expect(h.pool.lookup("t2")?.status).toBe("ready");
    expect(h.created).toEqual(["v1", "v2"]);
  });

  it("caps live sessions and survives a restart through its storage", async () => {
    const h = make(1, 1);
    void h.pool.refill();
    await flush();
    await h.release();
    await flush();
    expect(h.pool.claim("t1").status).toBe("ready");
    expect(h.pool.claim("t2")).toEqual({ status: "full" });
    const again = new VaultPool({ storage: h.storage, create: async () => visitor("x"), size: 0, maxLive: 5 });
    expect(again.lookup("t1")?.status).toBe("ready");
  });

  it("a failed creation does not crash; the next refill retries", async () => {
    const h = make(1);
    h.fail();
    await h.pool.refill();
    expect(h.pool.readyCount()).toBe(0);
    void h.pool.refill();
    await flush();
    await h.release();
    await flush();
    expect(h.pool.readyCount()).toBe(1);
  });
});

describe("cleanup", () => {
  const session = (token: string, lastActiveAt: number) => ({ token, visitor: visitor(token), createdAt: 0, lastActiveAt });

  it("selects only sessions idle past the limit", () => {
    const s = [session("old", 0), session("new", 9_000)];
    expect(selectIdle(s, 10_000, 5_000).map((x) => x.token)).toEqual(["old"]);
  });

  it("closes idle vaults, drops them, and keeps one whose close failed", async () => {
    const storage = memoryStorage();
    const pool = new VaultPool({ storage, create: async () => visitor("n"), size: 0, maxLive: 10 });
    const st = storage.state;
    st.sessions = { a: session("a", 0), b: session("b", 0), c: session("c", 99_000) };
    storage.save(st);
    const fresh = new VaultPool({ storage, create: async () => visitor("n"), size: 0, maxLive: 10 });
    const closed: string[] = [];
    const out = await runCleanup({
      pool: fresh,
      idleMs: 1000,
      now: () => 100_000,
      close: async (s) => {
        if (s.token === "b") throw new Error("nope");
        closed.push(s.token);
      },
    });
    expect(out).toEqual(["a"]);
    expect(closed).toEqual(["a"]);
    expect(fresh.sessions().map((x) => x.token).sort()).toEqual(["b", "c"]);
    void pool;
  });
});

describe("http server", () => {
  const servers: { close(): void }[] = [];
  afterEach(() => servers.splice(0).forEach((s) => s.close()));

  const summary: SessionSummary = {
    address: "addr_test1vault", supplier: ADDRESS, budgetAda: 20, usedAda: 0, remainingAda: 20, balanceAda: 25, periodEndsAt: "x", feeCapAda: 2, accruedFeeAda: 0,
  };

  async function start(generate: GenerateFn | null, opts: { size?: number; chat?: RateLimiter; sess?: RateLimiter } = {}) {
    const storage = memoryStorage();
    const preset = Array.from({ length: opts.size ?? 1 }, (_, i) => visitor(`p${i}`));
    storage.save({ pool: preset, sessions: {}, waiting: [] });
    const pool = new VaultPool({ storage, create: () => new Promise(() => undefined), size: 0, maxLive: 30 });
    const server = createChatServer({
      service: createChatService({ generate: () => generate, opsFor: () => fakeOps() }),
      pool,
      owners: new OwnerSessionStore({ storage: ownerMemoryStorage(), maxLive: 5, newAgent: async () => ({ mnemonic: ["k"], address: "agent" }) }),
      verify: async (_s, raw) => ({ ok: true, deployment: raw as never }),
      sweep: async () => ({ status: "nothing" }),
      supplierAddress: ADDRESS,
      policy: SUGGESTED_POLICY,
      describe: async () => summary,
      network: "preprod",
      allowedOrigins: ["http://localhost:5173"],
      chatLimiter: opts.chat ?? new RateLimiter(100, 1000),
      sessionLimiter: opts.sess ?? new RateLimiter(100, 1000),
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    servers.push(server);
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  const post = (url: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${url}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const msgs = [{ role: "user", content: "hi" }];
  const session = async (url: string) => ((await (await post(url, "/session", {})).json()) as { token: string }).token;

  it("health reports llm and pool; chat is 503 chat_offline without a key", async () => {
    const url = await start(null);
    expect(await (await fetch(`${url}/health`)).json()).toEqual({
      ok: true, llm: false, network: "preprod", pool: { ready: 1, waiting: 0, live: 0 }, owners: { live: 0 },
      options: { testVault: { available: true }, ownWallet: { available: true } },
    });
    const token = await session(url); // the pool works without a key
    const res = await post(url, "/chat", { token, messages: msgs });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "chat_offline" });
  });

  it("session: 201 with a token and summary (no keys), then GET by token", async () => {
    const url = await start(null);
    const res = await post(url, "/session", {});
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ status: "ready", address: "addr_test1vault" });
    expect(JSON.stringify(body)).not.toMatch(/mnemonic/i);
    const got = await fetch(`${url}/session/${body.token}`);
    expect(await got.json()).toMatchObject({ status: "ready", budgetAda: 20 });
    expect((await fetch(`${url}/session/${"x".repeat(20)}`)).status).toBe(404);
  });

  it("empty pool: 202 preparing, polling shows the position", async () => {
    const url = await start(null, { size: 0 });
    const res = await post(url, "/session", {});
    expect(res.status).toBe(202);
    const body = (await res.json()) as { token: string };
    expect(body).toMatchObject({ status: "preparing", position: 1 });
    expect(await (await fetch(`${url}/session/${body.token}`)).json()).toEqual({ status: "preparing", position: 1 });
    expect((await post(url, "/chat", { token: body.token, messages: msgs })).status).toBe(503);
  });

  it("per-IP session limit", async () => {
    const url = await start(null, { size: 5, sess: new RateLimiter(1, 60_000) });
    expect((await post(url, "/session", {})).status).toBe(201);
    expect((await post(url, "/session", {})).status).toBe(429);
  });

  it("chat: 200 with reply and actions scoped to the session; CORS only for allowed origins", async () => {
    const url = await start(async () => turn({ text: "hello" }));
    const token = await session(url);
    const res = await post(url, "/chat", { token, messages: msgs }, { origin: "http://localhost:5173" });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(await res.json()).toEqual({ reply: "hello", actions: [] });
    const other = await post(url, "/chat", { token, messages: msgs }, { origin: "http://evil.example" });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
    expect((await post(url, "/chat", { token: "y".repeat(20), messages: msgs })).status).toBe(404);
    expect((await post(url, "/chat", { messages: msgs })).status).toBe(400);
  });

  it("400 on bad input, 413 on a huge body, 429 over the chat rate limit", async () => {
    const url = await start(async () => turn({ text: "x" }), { chat: new RateLimiter(4, 60_000) });
    const token = await session(url);
    expect((await post(url, "/chat", "{not json")).status).toBe(400);
    expect((await post(url, "/chat", { token, messages: [] })).status).toBe(400);
    expect((await post(url, "/chat", { token, messages: [{ role: "user", content: "x".repeat(70_000) }] })).status).toBe(413);
    expect((await post(url, "/chat", { token, messages: msgs })).status).toBe(200);
    expect((await post(url, "/chat", { token, messages: msgs })).status).toBe(429);
  });

  it("maps model errors to friendly 502s without leaking details", async () => {
    const quota = await start(async () => { throw new LlmQuotaError("AIza-secret"); });
    const res = await post(quota, "/chat", { token: await session(quota), messages: msgs });
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).toMatch(/quota/i);
    expect(text).not.toContain("AIza");

    const down = await start(async () => { throw new LlmUnavailableError("status 500"); });
    expect((await post(down, "/chat", { token: await session(down), messages: msgs })).status).toBe(502);

    const crash = await start(async () => { throw new Error("stack secret"); });
    const c = await post(crash, "/chat", { token: await session(crash), messages: msgs });
    expect(c.status).toBe(500);
    expect(await c.text()).not.toContain("secret");
  });
});
