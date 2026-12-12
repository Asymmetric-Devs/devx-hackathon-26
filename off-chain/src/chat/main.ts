import { MeshWallet } from "@meshsdk/core";
import { GoogleGenAI } from "@google/genai";
import { parse as parseDotenv } from "dotenv";
import { existsSync, readFileSync } from "node:fs";

import { hasBundledBlueprint } from "../blueprint.js";
import { createProvider, createWalletFromEnv, loadEnv, resolveNetwork } from "../node.js";
import { deriveVault } from "../vault.js";
import { verifyVault } from "./bind.js";
import { sweepFloat } from "./ops.js";
import { ownerFileStorage, OwnerSessionStore, SUGGESTED_POLICY } from "./owner-sessions.js";
import { createKeyReader } from "./keys.js";
import { createChatService, createGeminiGenerate, DEFAULT_MODEL, type GenerateFn } from "./agent.js";
import { runCleanup } from "./cleanup.js";
import { Mutex, PaymentCap, RateLimiter } from "./limits.js";
import { createProvisioner, DEFAULT_SPONSOR_CONFIG, visitorOps } from "./provisioner.js";
import { createChatServer } from "./server.js";
import { fileStorage, refillDelayMs, VaultPool } from "./visitors.js";

// `just agent-server`: the AI agent chat endpoint with a vault per visitor.
//
// Two ways in. "Test vault": the sponsor wallet (MNEMONIC, optional, TESTNET
// ONLY) owns a pooled vault per visitor. "Own wallet": the visitor owns and
// funds the vault; this server only holds the agent key of the session.
//
// Env (off-chain/.env.local works): MNEMONIC (optional: the sponsor wallet; without
// it the test-vault option is off), BLOCKFROST_PROJECT_ID or DEMETER_API_KEY,
// SUPPLIER_ADDRESS, GEMINI_API_KEY / GEMINI_MODEL, CHAT_PORT (8787),
// CHAT_ALLOWED_ORIGINS (http://localhost:5173), VAULT_POOL_SIZE (3),
// VAULT_IDLE_HOURS (6), MAX_LIVE_VAULTS (30), VISITOR_BUDGET_ADA (20),
// VISITOR_FUND_ADA (25), VISITOR_FLOAT_ADA (6), VISITOR_STATE_FILE
// (.data/visitors.json, holds agent keys: gitignored), OWNER_STATE_FILE
// (.data/owners.json, same), MAX_LIVE_OWNER_SESSIONS (30), OWNER_IDLE_HOURS (6),
// CHAT_MAX_PAYMENTS_PER_HOUR (20).

const ADA = 1_000_000;
const ENV_LOCAL = ".env.local";
const DEFAULT_PROBE = "addr_test1vqeux7xwusdju9dvsj8h7mca9aup2k439kfmwy773xxc2hcu7zy99";

const num = (raw: string | undefined, fallback: number) => {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const readKeyFromEnv = () => {
  const fromProcess = (process.env.GEMINI_API_KEY ?? "").trim();
  if (fromProcess) return fromProcess;
  if (!existsSync(ENV_LOCAL)) return undefined;
  try {
    return parseDotenv(readFileSync(ENV_LOCAL)).GEMINI_API_KEY;
  } catch {
    return undefined;
  }
};

async function main() {
  const log = (line: string) => console.log(`[agent-server] ${line}`);
  if (!hasBundledBlueprint()) throw new Error("No blueprint bundled. Run: just -f on-chain/Justfile build");
  const loaded = loadEnv();
  if (!loaded.ok) throw new Error(`Missing configuration: ${loaded.missing.join(", ")}. See .env.example.`);
  const env = loaded.env;
  if (env.networkId !== 0) throw new Error("The agent chat is for test networks only; refusing to run on mainnet.");
  const sponsored = env.mnemonic.length > 0;

  const demo = JSON.parse(readFileSync("../deployments/preprod-demo.json", "utf8")) as {
    policy: { allowedRecipients: string[] };
  };
  const supplier = (process.env.SUPPLIER_ADDRESS ?? "").trim() || demo.policy.allowedRecipients[0] || "";

  const provider = createProvider(env.provider);
  const network = await resolveNetwork(env, provider);
  const explorerNetwork = env.provider.kind === "yaci" ? undefined : env.network;

  // Startup checklist, for a reader who is not a developer.
  let chainOk = true;
  let sponsorLine = "off (MNEMONIC not set: only the own-wallet option is offered)";
  let sponsor: Awaited<ReturnType<typeof createWalletFromEnv>>["wallet"] | null = null;
  let sponsorAddress = "";
  try {
    if (sponsored) {
      sponsor = (await createWalletFromEnv(env, "owner", provider)).wallet;
      sponsorAddress = await sponsor.getChangeAddress();
      const utxos = await provider.fetchAddressUTxOs(sponsorAddress);
      const total = utxos.reduce((n, u) => n + Number(u.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? 0), 0);
      const ada = `${(total / ADA).toFixed(1)} ADA`;
      sponsorLine = `${sponsorAddress.slice(0, 24)}...  balance ${ada}${total === 0 ? "  <- fund it from the faucet" : ""}`;
    } else {
      await provider.fetchAddressUTxOs(supplier || DEFAULT_PROBE);
    }
  } catch {
    chainOk = false;
  }
  const getKey = createKeyReader(readKeyFromEnv);
  console.log("agent-server checklist");
  console.log(`  chain connection  ${chainOk ? "ok" : "FAILED (check BLOCKFROST_PROJECT_ID)"} (${env.network})`);
  console.log(`  test-vault sponsor ${sponsorLine}`);
  console.log(`  supplier address  ${supplier ? "set" : "MISSING (set SUPPLIER_ADDRESS)"}`);
  console.log(`  Gemini API key    ${getKey() ? "present" : `MISSING (paste GEMINI_API_KEY into off-chain/${ENV_LOCAL}; no restart needed)`}`);
  if (!supplier) throw new Error("SUPPLIER_ADDRESS is not set and the demo vault has no recipient to reuse.");

  const opsFor = visitorOps({ provider, network, networkId: env.networkId, explorerNetwork });

  let provisioner: ReturnType<typeof createProvisioner> | null = null;
  let pool: VaultPool | undefined;
  if (sponsor) {
    provisioner = createProvisioner({
      provider,
      sponsor: { input: { provider, wallet: sponsor, network }, address: sponsorAddress },
      networkId: env.networkId,
      explorerNetwork,
      mutex: new Mutex(),
      config: {
        ...DEFAULT_SPONSOR_CONFIG(supplier, env.treasuryAddress),
        budgetLovelace: Math.round(num(process.env.VISITOR_BUDGET_ADA, 20) * ADA),
        fundLovelace: Math.round(num(process.env.VISITOR_FUND_ADA, 25) * ADA),
        agentFloatLovelace: Math.round(num(process.env.VISITOR_FLOAT_ADA, 6) * ADA),
      },
    });
    pool = new VaultPool({
      storage: fileStorage((process.env.VISITOR_STATE_FILE ?? "").trim() || ".data/visitors.json"),
      create: provisioner.create,
      size: Math.max(0, Math.round(num(process.env.VAULT_POOL_SIZE, 3))),
      maxLive: Math.round(num(process.env.MAX_LIVE_VAULTS, 30)),
      log,
    });
  }

  const owners = new OwnerSessionStore({
    storage: ownerFileStorage((process.env.OWNER_STATE_FILE ?? "").trim() || ".data/owners.json"),
    newAgent: async () => {
      const mnemonic = MeshWallet.brew() as string[];
      const w = new MeshWallet({ networkId: env.networkId, fetcher: provider, submitter: provider, key: { type: "mnemonic", words: mnemonic } });
      await w.init();
      return { mnemonic, address: await w.getChangeAddress() };
    },
    maxLive: Math.round(num(process.env.MAX_LIVE_OWNER_SESSIONS, 30)),
  });

  let cachedKey = "";
  let cachedGenerate: GenerateFn | null = null;
  const model = (process.env.GEMINI_MODEL ?? "").trim() || DEFAULT_MODEL;
  const service = createChatService({
    generate: () => {
      const key = getKey();
      if (!key) return null;
      if (key !== cachedKey) {
        cachedKey = key;
        cachedGenerate = createGeminiGenerate(new GoogleGenAI({ apiKey: key }), model);
      }
      return cachedGenerate;
    },
    opsFor,
    cap: new PaymentCap(num(process.env.CHAT_MAX_PAYMENTS_PER_HOUR, 20), 3_600_000),
  });

  const explorerAddress = (address: string) =>
    explorerNetwork ? `https://${explorerNetwork === "mainnet" ? "" : `${explorerNetwork}.`}cardanoscan.io/address/${address}` : undefined;
  const server = createChatServer({
    service,
    pool,
    poolOffReason: "No sponsor wallet is configured on this server.",
    owners,
    supplierAddress: supplier,
    policy: SUGGESTED_POLICY,
    verify: (session, raw) =>
      verifyVault({ provider, networkId: env.networkId, agentAddress: session.agentAddress, supplier, raw }),
    sweep: (session, ownerAddress) =>
      sweepFloat({ provider, networkId: env.networkId, mnemonic: session.agentMnemonic, deployment: session.deployment!, ownerAddress }),
    describe: async (visitor) => {
      const s = await opsFor(visitor).status();
      const address = deriveVault(visitor.deployment).wallet.address;
      return {
        address,
        explorerUrl: explorerAddress(address),
        supplier: s.allowedRecipients[0]?.address ?? supplier,
        budgetAda: s.budgetAda,
        usedAda: s.usedAda,
        remainingAda: s.remainingAda,
        balanceAda: s.balanceAda,
        periodEndsAt: s.periodEndsAt,
        feeCapAda: s.feeCapAda,
        accruedFeeAda: s.accruedFeeAda,
      };
    },
    network: env.network,
    allowedOrigins: (process.env.CHAT_ALLOWED_ORIGINS ?? "http://localhost:5173")
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean),
    chatLimiter: new RateLimiter(10, 10 * 60_000),
    sessionLimiter: new RateLimiter(3, 24 * 3_600_000),
    log,
  });

  const port = num(process.env.CHAT_PORT, 8787);
  server.listen(port, () => log(`listening on http://localhost:${port}`));

  if (pool && provisioner) {
    const live = pool;
    const prov = provisioner;
    // The pool fills whether or not the Gemini key is set. Request budget: a full
    // pool reads nothing from the chain, so it is only checked every 5 min (claims
    // and queued tokens trigger a refill on their own); a short pool, or one whose
    // creation failed, is retried every 2 min (each try costs a few provider requests).
    const scheduleRefill = () => {
      setTimeout(() => {
        const work = live.needsRefill() ? live.refill() : Promise.resolve();
        void work.finally(scheduleRefill);
      }, refillDelayMs(live)).unref();
    };
    void live.refill();
    scheduleRefill();
    const idleMs = num(process.env.VAULT_IDLE_HOURS, 6) * 3_600_000;
    // Local scan of sessions; the chain is only touched when an idle vault is closed.
    setInterval(
      () => void runCleanup({ pool: live, idleMs, close: prov.close, log }).then((c) => c.length && log(`closed ${c.length} idle vault(s)`)),
      10 * 60_000,
    ).unref();
  }
  // Owner sessions: forget idle ones (and their agent keys). The vault is the visitor's and stays.
  const ownerIdleMs = num(process.env.OWNER_IDLE_HOURS, 6) * 3_600_000;
  setInterval(() => {
    const n = owners.expireIdle(ownerIdleMs);
    if (n) log(`forgot ${n} idle own-wallet session(s)`);
  }, 10 * 60_000).unref();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
