import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { ChatOfflineError, type ChatService, LlmQuotaError, LlmUnavailableError } from "./agent.js";
import { RateLimiter } from "./limits.js";
import { parseChatBody } from "./validate.js";
import { newToken, type Session, type VaultPool, type Visitor } from "./visitors.js";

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
};

export type ServerOptions = {
  service: ChatService;
  pool: VaultPool;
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
  const { service, pool, network, allowedOrigins } = options;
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

  const view = async (session: Session) => ({
    status: "ready" as const,
    ...(await options.describe(session.visitor)),
  });

  return createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "origin");
    }
    res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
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
          pool: { ready: pool.readyCount(), waiting: pool.waitingCount(), live: pool.liveCount() },
        });
      }

      if (req.method === "POST" && path === "/session") {
        if (!options.sessionLimiter.allow(ip)) {
          return send(res, 429, { error: "rate_limited", message: "Too many test vaults from your address today. Try again tomorrow." });
        }
        const token = newToken();
        const claim = pool.claim(token);
        if (claim.status === "full") {
          return send(res, 503, { error: "capacity", message: "All test vaults are in use right now. Try again in a few hours." });
        }
        if (claim.status === "preparing") return send(res, 202, { token, status: "preparing", position: claim.position });
        return send(res, 201, { token, ...(await view(claim.session)) });
      }

      const sessionMatch = /^\/session\/([A-Za-z0-9_-]{16,64})$/.exec(path);
      if (req.method === "GET" && sessionMatch) {
        const found = pool.lookup(sessionMatch[1]!);
        if (!found || found.status === "full") return send(res, 404, { error: "unknown_session" });
        if (found.status === "preparing") return send(res, 200, { status: "preparing", position: found.position });
        pool.touch(found.session.token);
        return send(res, 200, await view(found.session));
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
        const found = pool.lookup(token);
        if (!found || found.status === "full") return send(res, 404, { error: "unknown_session" });
        if (found.status === "preparing") return send(res, 409, { error: "preparing", position: found.position });
        const parsed = parseChatBody(body.value);
        if (!parsed.ok) return send(res, 400, { error: "invalid_request", message: parsed.error });
        pool.touch(token);
        try {
          return send(res, 200, await service.chat(found.session.visitor, parsed.value));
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
