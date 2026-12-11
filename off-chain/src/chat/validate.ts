import { deserializeAddress } from "@meshsdk/core";

// Input validation for the public chat endpoint and the pay tool. The model's
// tool arguments are untrusted, so every field is checked here.

export const MAX_TURNS = 20;
export const MAX_CONTENT_CHARS = 2000;
export const MAX_PAY_ADA = 1000;
const LOVELACE_PER_ADA = 1_000_000;

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** The body of POST /chat: `{ messages: [{ role, content }] }`, text only, ending on a user turn. */
export function parseChatBody(body: unknown): Parsed<ChatMessage[]> {
  const messages = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(messages) || messages.length === 0) return { ok: false, error: "messages must be a non-empty array" };
  if (messages.length > MAX_TURNS) return { ok: false, error: `at most ${MAX_TURNS} messages` };
  const out: ChatMessage[] = [];
  for (const m of messages) {
    const role = (m as { role?: unknown } | null)?.role;
    const content = (m as { content?: unknown } | null)?.content;
    if (role !== "user" && role !== "assistant") return { ok: false, error: "role must be user or assistant" };
    if (typeof content !== "string" || content.trim() === "") return { ok: false, error: "content must be a non-empty string" };
    if (content.length > MAX_CONTENT_CHARS) return { ok: false, error: `content is limited to ${MAX_CONTENT_CHARS} characters` };
    out.push({ role, content });
  }
  if (out[0]!.role !== "user" || out[out.length - 1]!.role !== "user") {
    return { ok: false, error: "the conversation must start and end with a user message" };
  }
  return { ok: true, value: out };
}

/** A bech32 Shelley address on the vault's network. */
export function validateRecipient(value: unknown, networkId: 0 | 1): Parsed<string> {
  if (typeof value !== "string") return { ok: false, error: "recipient must be a string" };
  const address = value.trim();
  const prefix = networkId === 1 ? "addr1" : "addr_test1";
  if (!address.startsWith(prefix)) {
    return { ok: false, error: `recipient must be a ${networkId === 1 ? "mainnet" : "test network"} address (${prefix}...)` };
  }
  try {
    const decoded = deserializeAddress(address);
    // Both credentials must decode; Mesh throws on a bad checksum or length.
    if (!decoded.pubKeyHash && !decoded.scriptHash) throw new Error("no payment credential");
  } catch {
    return { ok: false, error: "recipient is not a valid bech32 address" };
  }
  return { ok: true, value: address };
}

/** 0 < ADA <= 1000, converted to whole lovelace. */
export function validateAmountAda(value: unknown): Parsed<number> {
  if (typeof value !== "number" || !Number.isFinite(value)) return { ok: false, error: "amount_ada must be a number" };
  if (value <= 0) return { ok: false, error: "amount_ada must be greater than 0" };
  if (value > MAX_PAY_ADA) return { ok: false, error: `amount_ada must be at most ${MAX_PAY_ADA}` };
  const lovelace = Math.round(value * LOVELACE_PER_ADA);
  if (lovelace <= 0) return { ok: false, error: "amount_ada is too small" };
  return { ok: true, value: lovelace };
}
