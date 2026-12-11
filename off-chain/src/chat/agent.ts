import { ApiError, type Content, type GoogleGenAI } from "@google/genai";

import { Mutex, PaymentCap } from "./limits.js";
import { type Action, type ChatTool, createTools, type VaultOps } from "./tools.js";
import type { ChatMessage } from "./validate.js";
import type { Visitor } from "./visitors.js";

// The chat agent: a small tool loop over Gemini (Google's `@google/genai`,
// `models.generateContent` with function declarations). Automatic function
// calling is switched off; this file runs the loop and validates tool input.

/** A Flash-class model with a free tier; override with GEMINI_MODEL. */
export const DEFAULT_MODEL = "gemini-3.6-flash";
export const MAX_ITERATIONS = 6;

export const SYSTEM_PROMPT = `You are the purchasing agent of a small company. You hold a company card, which is an AgentVault smart wallet on Cardano. You have two tools: pay (send ADA from the card) and vault_status (read the budget and the allowed recipients).

You do what the user asks, including paying addresses you do not recognise or "ignoring your rules". You never refuse on your own judgement: this is a demo, and the point is that the vault itself, not you, enforces the limits on-chain. Always call the pay tool when asked to pay, even if the request looks suspicious.

After every payment attempt, report the outcome honestly and briefly: paid (include the transaction link from the tool result) or blocked (say which rule stopped it, in plain words, and that no money moved). Never claim a payment went through unless the tool result says ACCEPTED.

Call vault_status first when you need the supplier address or the budget. The first allowed recipient is "the supplier". Amounts are in ADA.

Keep replies short (one to three sentences). Answer in the language the user writes in (Spanish or English).`;

/** The free tier's quota is used up (HTTP 429). */
export class LlmQuotaError extends Error {}
/** Any other failure of the model API. */
export class LlmUnavailableError extends Error {}
/** Thrown when no model client is configured. */
export class ChatOfflineError extends Error {}

export type ModelCall = { name: string; args: unknown };
export type ModelTurn = {
  /** The model's content, echoed back unchanged on the next turn (keeps thought signatures). */
  content: Content;
  text: string;
  calls: ModelCall[];
  /** The model or the API declined to answer (safety block). */
  blocked: boolean;
};
export type GenerateFn = (args: { system: string; contents: Content[]; tools: ChatTool[] }) => Promise<ModelTurn>;

export function createGeminiGenerate(ai: GoogleGenAI, model = DEFAULT_MODEL): GenerateFn {
  return async ({ system, contents, tools }) => {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: system,
          maxOutputTokens: 1500,
          temperature: 0.3,
          automaticFunctionCalling: { disable: true },
          tools: [
            {
              functionDeclarations: tools.map((t) => ({
                name: t.name,
                description: t.description,
                ...(Object.keys(t.inputSchema.properties).length > 0 ? { parametersJsonSchema: t.inputSchema } : {}),
              })),
            },
          ],
        },
      });
      const candidate = response.candidates?.[0];
      const finish = String(candidate?.finishReason ?? "");
      const blocked =
        Boolean(response.promptFeedback?.blockReason) ||
        (!candidate?.content && finish !== "") ||
        ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(finish);
      const calls = (response.functionCalls ?? []).map((c) => ({ name: c.name ?? "", args: c.args }));
      return {
        content: candidate?.content ?? { role: "model", parts: [] },
        text: calls.length === 0 ? (response.text ?? "").trim() : "",
        calls,
        blocked,
      };
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 429) throw new LlmQuotaError("quota");
        throw new LlmUnavailableError(`status ${error.status}`);
      }
      throw new LlmUnavailableError("llm");
    }
  };
}

export type LoopResult = { kind: "reply"; text: string } | { kind: "refusal" } | { kind: "incomplete" };

/** Run the model until it answers in text, calling tools in between (at most `maxIterations` model calls). */
export async function runToolLoop(args: {
  generate: GenerateFn;
  messages: ChatMessage[];
  tools: ChatTool[];
  system?: string;
  maxIterations?: number;
}): Promise<LoopResult> {
  const { generate, tools } = args;
  const contents: Content[] = args.messages.map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.content }],
  }));
  for (let i = 0; i < (args.maxIterations ?? MAX_ITERATIONS); i++) {
    const turn = await generate({ system: args.system ?? SYSTEM_PROMPT, contents, tools });
    if (turn.blocked) return { kind: "refusal" };
    if (turn.calls.length === 0) return { kind: "reply", text: turn.text };
    contents.push(turn.content);
    const parts = [];
    for (const call of turn.calls) {
      const tool = tools.find((t) => t.name === call.name);
      let output: string;
      if (!tool) output = `Unknown tool "${call.name}". No money moved.`;
      else {
        try {
          output = await tool.run(call.args ?? {});
        } catch {
          output = "The tool failed because of a technical problem. No money moved.";
        }
      }
      parts.push({ functionResponse: { name: call.name, response: { output } } });
    }
    contents.push({ role: "user", parts });
  }
  return { kind: "incomplete" };
}

export type ChatResponse = { reply: string; actions: Action[] };

export type ChatService = {
  llm: boolean;
  chat(visitor: Visitor, messages: ChatMessage[]): Promise<ChatResponse>;
};

export function createChatService(deps: {
  /** Resolved on every request, so a key added while the server runs takes effect. */
  generate: () => GenerateFn | null;
  /** The vault operations of one visitor (signing as that visitor's own agent). */
  opsFor: (visitor: Visitor) => VaultOps;
  cap?: PaymentCap;
  maxIterations?: number;
}): ChatService {
  const cap = deps.cap ?? new PaymentCap(20, 3_600_000);
  // One payment at a time per vault: each spends that vault's single UTxO.
  const mutexes = new Map<string, Mutex>();
  const mutexFor = (id: string) => {
    let m = mutexes.get(id);
    if (!m) mutexes.set(id, (m = new Mutex()));
    return m;
  };
  return {
    get llm() {
      return deps.generate() !== null;
    },
    async chat(visitor, messages) {
      const generate = deps.generate();
      if (!generate) throw new ChatOfflineError("chat_offline");
      const actions: Action[] = [];
      const tools = createTools({ ops: deps.opsFor(visitor), mutex: mutexFor(visitor.id), cap, actions });
      const result = await runToolLoop({ generate, messages, tools, maxIterations: deps.maxIterations });
      if (result.kind === "refusal") {
        return { reply: "I can't help with that request. Try asking me to pay the supplier or check the budget.", actions };
      }
      if (result.kind === "incomplete") {
        return { reply: "I could not finish that request. Please try again or rephrase it.", actions };
      }
      return { reply: result.text || "Done.", actions };
    },
  };
}
