import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { ChatOfflineError, type ChatService, LlmQuotaError, LlmUnavailableError } from "./agent.js";
import { RateLimiter } from "./limits.js";
import type { BindCheck } from "./bind.js";
import type { SweepResult } from "./ops.js";
import { type OwnerSession, type OwnerSessionStore, type SuggestedPolicy, visitorOfOwner } from "./owner-sessions.js";
import { parseChatBody } from "./validate.js";
import { newToken, type VaultPool, type Visitor } from "./visitors.js";
import type { VaultDeployment } from "../vault.js";

export const BODY_LIMIT_BYTES = 64 * 1024;

/** What the browser may know about its vault. No keys. */
export type SessionSummary = {
  address: string;
  explorerUrl?: string;
  supplier: string;
  budgetAda: number;
  usedAda: number;
  remainingAda: number;
  balanceAda: number;
  periodEndsAt: string;
  feeCapAda: number;
  accruedFeeAda: number;
};

export type ServerOptions = {
  service: ChatService;
  /** Sponsored test vaults. Absent when no sponsor wallet is configured. */
  pool?: VaultPool;
  /** Why the test-vault option is off, when `pool` is absent. */
  poolOffReason?: string;
  /** Sessions where the visitor owns the vault (their own wallet). */
  owners: OwnerSessionStore;
  /** Checks a deployment against the chain for this session's agent. */
  verify: (session: OwnerSession, raw: unknown) => Promise<BindCheck>;
  /** Sends the agent's leftover float to the owner once the vault is closed. */
  sweep: (session: OwnerSession, ownerAddress: string) => Promise<SweepResult>;
  supplierAddress: string;
  policy: SuggestedPolicy;
  describe: (visitor: Visitor) => Promise<SessionSummary>;
  network: string;
  allowedOrigins: string[];
  /** Chats per IP. */
  chatLimiter: RateLimiter;
  /** New sessions per IP (e.g. 3 per day). */
  sessionLimiter: RateLimiter;
  log?: (line: string) => void;
};

class BodyTooLarge extends Error {}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > BODY_LIMIT_BYTES) throw new BodyTooLarge();
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** The plain `node:http` chat server. */
export function createChatServer(options: ServerOptions): Server {
  const { service, pool, owners, network, allowedOrigins } = options;
  const log = options.log ?? (() => undefined);

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

  const readJson = async (req: IncomingMessage, res: ServerResponse): Promise<{ value: unknown } | null> => {
    let raw: string;
    try {
      raw = await readBody(req);
    } catch (error) {
      if (error instanceof BodyTooLarge) send(res, 413, { error: "body_too_large" });
      else throw error;
      return null;
    }
    try {
      return { value: raw === "" ? {} : JSON.parse(raw) };
    } catch {
      send(res, 400, { error: "invalid_json" });
      return null;
    }
  };

  const view = async (visitor: Visitor, kind: "pool" | "owner", agentAddress?: string) => ({
    status: "ready" as const,
    kind,
    ...(agentAddress ? { agentAddress } : {}),
    supplierAddress: options.supplierAddress,
    deployment: visitor.deployment,
    ...(await options.describe(visitor)),
  });
  const awaiting = (session: OwnerSession) => ({
    status: "awaiting_vault" as const,
    kind: "owner" as const,
    agentAddress: session.agentAddress,
    supplierAddress: options.supplierAddress,
    policy: options.policy,
  });
  const ownerState = (session: OwnerSession) => {
    const visitor = visitorOfOwner(session);
    return visitor ? view(visitor, "owner", session.agentAddress) : awaiting(session);
  };

  /** Test vaults: available when the pool has a vault ready. */
  const testVault = () => {
    if (!pool) return { available: false, reason: options.poolOffReason ?? "No sponsor wallet is configured on this server." };
    if (pool.readyCount() === 0) return { available: false, reason: "No test vault is ready right now. They refill in a minute or two." };
    if (pool.liveCount() >= pool.capacity) return { available: false, reason: "All test vaults are in use right now." };
    return { available: true };
  };

  return createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "origin");
    }
    res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type");

    const path = (req.url ?? "").split("?")[0] ?? "";
    const ip = req.socket.remoteAddress ?? "unknown";
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.method === "GET" && path === "/health") {
        return send(res, 200, {
          ok: true,
          llm: service.llm,
          network,
          pool: pool ? { ready: pool.readyCount(), waiting: pool.waitingCount(), live: pool.liveCount() } : null,
          owners: { live: owners.liveCount() },
          options: { testVault: testVault(), ownWallet: { available: true } },
        });
      }

      if (req.method === "POST" && path === "/session") {
        const body = await readJson(req, res);
        if (!body) return;
        const kind = (body.value as { kind?: unknown } | null)?.kind ?? "pool";
        if (kind !== "pool" && kind !== "owner") return send(res, 400, { error: "invalid_request", message: "kind must be pool or owner" });
        if (!options.sessionLimiter.allow(ip)) {
          return send(res, 429, { error: "rate_limited", message: "Too many sessions from your address today. Try again tomorrow." });
        }
        if (kind === "owner") {
          const session = await owners.create();
          if (session === "full") {
            return send(res, 503, { error: "capacity", message: "The agent is busy with other visitors right now. Try again in a few hours." });
          }
          return send(res, 201, { token: session.token, ...awaiting(session) });
        }
        if (!pool) return send(res, 503, { error: "pool_unavailable", message: testVault().reason });
        const token = newToken();
        const claim = pool.claim(token);
        if (claim.status === "full") {
          return send(res, 503, { error: "capacity", message: "All test vaults are in use right now. Try again in a few hours." });
        }
        if (claim.status === "preparing") return send(res, 202, { token, status: "preparing", position: claim.position });
        return send(res, 201, { token, ...(await view(claim.session.visitor, "pool")) });
      }

      const sessionMatch = /^\/session\/([A-Za-z0-9_-]{16,64})(\/vault|\/sweep)?$/.exec(path);
      if (sessionMatch) {
        const token = sessionMatch[1]!;
        const sub = sessionMatch[2];
        const owner = owners.get(token);
        if (owner) {
          if (!sub && req.method === "GET") {
            owners.touch(token);
            return send(res, 200, await ownerState(owner));
          }
          if (!sub && req.method === "DELETE") {
            owners.remove(token);
            return send(res, 200, { ok: true });
          }
          if (sub === "/vault" && req.method === "POST") {
            if (owner.deployment) return send(res, 409, { error: "already_bound", message: "This session already has a vault." });
            const body = await readJson(req, res);
            if (!body) return;
            const check = await options.verify(owner, (body.value as { deployment?: unknown } | null)?.deployment);
            if (!check.ok) return send(res, 400, { error: "invalid_vault", message: check.message });
            owners.bind(token, check.deployment as VaultDeployment);
            return send(res, 200, await ownerState(owners.get(token)!));
          }
          if (sub === "/sweep" && req.method === "POST") {
            if (!owner.deployment) return send(res, 409, { error: "awaiting_vault" });
            const body = await readJson(req, res);
            if (!body) return;
            const addr = (body.value as { ownerAddress?: unknown } | null)?.ownerAddress;
            if (typeof addr !== "string") return send(res, 400, { error: "invalid_request", message: "ownerAddress is required" });
            const result = await options.sweep(owner, addr);
            if (result.status === "vault_open") return send(res, 409, { error: "vault_open", message: "Close the vault first." });
            if (result.status === "wrong_owner") return send(res, 400, { error: "wrong_owner", message: "That address is not the vault's owner." });
            if (result.status === "swept") owners.remove(token);
            return send(res, 200, result);
          }
        }
        if (!sub && req.method === "GET" && pool) {
          const found = pool.lookup(token);
          if (!found || found.status === "full") return send(res, 404, { error: "unknown_session" });
          if (found.status === "preparing") return send(res, 200, { status: "preparing", position: found.position });
          pool.touch(found.session.token);
          return send(res, 200, await view(found.session.visitor, "pool"));
        }
        return send(res, 404, { error: "unknown_session" });
      }

      if (req.method === "POST" && path === "/chat") {
        if (!service.llm) return send(res, 503, { error: "chat_offline" });
        if (!options.chatLimiter.allow(ip)) {
          return send(res, 429, { error: "rate_limited", message: "Too many chats from your address. Try again in a few minutes." });
        }
        const body = await readJson(req, res);
        if (!body) return;
        const token = (body.value as { token?: unknown } | null)?.token;
        if (typeof token !== "string") return send(res, 400, { error: "invalid_request", message: "token is required" });
        let visitor: Visitor;
        const owner = owners.get(token);
        if (owner) {
          const v = visitorOfOwner(owner);
          if (!v) return send(res, 409, { error: "awaiting_vault", message: "Create the agent's vault first." });
          visitor = v;
        } else {
          const found = pool?.lookup(token);
          if (!found || found.status === "full") return send(res, 404, { error: "unknown_session" });
          if (found.status === "preparing") return send(res, 409, { error: "preparing", position: found.position });
          visitor = found.session.visitor;
        }
        const parsed = parseChatBody(body.value);
        if (!parsed.ok) return send(res, 400, { error: "invalid_request", message: parsed.error });
        if (owner) owners.touch(token);
        else pool?.touch(token);
        try {
          return send(res, 200, await service.chat(visitor, parsed.value));
        } catch (error) {
          if (error instanceof ChatOfflineError) return send(res, 503, { error: "chat_offline" });
          if (error instanceof LlmQuotaError) {
            log("llm quota");
            return send(res, 502, { error: "llm_quota", message: "The free AI quota is used up for now. Please try again later." });
          }
          if (error instanceof LlmUnavailableError) {
            log("llm unavailable");
            return send(res, 502, { error: "llm_error", message: "The AI agent is unavailable right now. Please try again later." });
          }
          throw error;
        }
      }
      send(res, 404, { error: "not_found" });
    } catch (error) {
      // Never leak details: log the class only (messages can carry request data).
      log(`unhandled ${error instanceof Error ? error.name : "error"}`);
      if (!res.headersSent) send(res, 500, { error: "internal_error", message: "Something went wrong." });
    }
  });
}
