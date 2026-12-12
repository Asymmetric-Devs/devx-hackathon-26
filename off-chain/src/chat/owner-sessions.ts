import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import type { VaultDeployment } from "../vault.js";
import type { Visitor } from "./visitors.js";
import { newToken } from "./visitors.js";

// Owner sessions (the visitor brings their own wallet). The visitor owns the vault; the server only holds the agent
// key it generated for the session and, once bound, the visitor's deployment.
// The key never leaves the server.

const ADA = 1_000_000;

/** What the browser is offered when it creates a vault for this agent. */
export const SUGGESTED_POLICY = {
  budgetAda: 20,
  period: "day" as const,
  fundAda: 25,
  maxNetworkFeeAda: 2,
  /** Sent to the agent address by the creation tx; it pays the agent's fees and collateral. */
  agentFloatAda: 6,
};
export type SuggestedPolicy = typeof SUGGESTED_POLICY;
export const lovelaceOf = (ada: number) => Math.round(ada * ADA);

export type OwnerSession = {
  token: string;
  /** The agent's own freshly generated key. Server-side only. */
  agentMnemonic: string[];
  agentAddress: string;
  /** Set once the visitor's vault has been verified against the chain. */
  deployment?: VaultDeployment;
  createdAt: number;
  lastActiveAt: number;
};

export const vaultIdOf = (d: VaultDeployment) => `${d.walletSeed.txHash}#${d.walletSeed.outputIndex}`;

export const visitorOfOwner = (s: OwnerSession): Visitor | null =>
  s.deployment ? { id: vaultIdOf(s.deployment), deployment: s.deployment, agentMnemonic: s.agentMnemonic, createdAt: s.createdAt } : null;

export type OwnerState = { sessions: Record<string, OwnerSession> };
export const emptyOwnerState = (): OwnerState => ({ sessions: {} });

export type OwnerStorage = { load(): OwnerState; save(state: OwnerState): void };

export function ownerMemoryStorage(initial: OwnerState = emptyOwnerState()): OwnerStorage & { state: OwnerState } {
  const box = { state: structuredClone(initial) };
  return {
    get state() {
      return box.state;
    },
    load: () => structuredClone(box.state),
    save: (s) => {
      box.state = structuredClone(s);
    },
  } as OwnerStorage & { state: OwnerState };
}

/** JSON file storage (written atomically, owner-readable only). Holds agent keys: keep it out of git. */
export function ownerFileStorage(path: string): OwnerStorage {
  return {
    load() {
      if (!existsSync(path)) return emptyOwnerState();
      try {
        const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<OwnerState>;
        return { sessions: raw.sessions ?? {} };
      } catch {
        return emptyOwnerState();
      }
    },
    save(state) {
      mkdirSync(dirname(path), { recursive: true });
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
      renameSync(tmp, path);
    },
  };
}

export type OwnerStoreOptions = {
  storage: OwnerStorage;
  /** A fresh agent key and its address. */
  newAgent: () => Promise<{ mnemonic: string[]; address: string }>;
  /** Cap on live sessions. */
  maxLive: number;
  now?: () => number;
};

export class OwnerSessionStore {
  private state: OwnerState;
  private now: () => number;

  constructor(private opts: OwnerStoreOptions) {
    this.state = opts.storage.load();
    this.now = opts.now ?? Date.now;
  }

  private save() {
    this.opts.storage.save(this.state);
  }

  liveCount(): number {
    return Object.keys(this.state.sessions).length;
  }

  /** A new awaiting-vault session with its own agent key, or "full" at the cap. */
  async create(): Promise<OwnerSession | "full"> {
    if (this.liveCount() >= this.opts.maxLive) return "full";
    const agent = await this.opts.newAgent();
    if (this.liveCount() >= this.opts.maxLive) return "full";
    const t = this.now();
    const session: OwnerSession = { token: newToken(), agentMnemonic: agent.mnemonic, agentAddress: agent.address, createdAt: t, lastActiveAt: t };
    this.state.sessions[session.token] = session;
    this.save();
    return session;
  }

  get(token: string): OwnerSession | undefined {
    return this.state.sessions[token];
  }

  touch(token: string): void {
    const s = this.state.sessions[token];
    if (!s) return;
    s.lastActiveAt = this.now();
    this.save();
  }

  bind(token: string, deployment: VaultDeployment): void {
    const s = this.state.sessions[token];
    if (!s) return;
    s.deployment = deployment;
    s.lastActiveAt = this.now();
    this.save();
  }

  remove(token: string): void {
    delete this.state.sessions[token];
    this.save();
  }

  /** Forget sessions idle for longer than `idleMs` (and their agent keys). The vault is the visitor's and stays. Returns the count. */
  expireIdle(idleMs: number): number {
    const t = this.now();
    const idle = Object.values(this.state.sessions).filter((s) => t - s.lastActiveAt > idleMs);
    for (const s of idle) delete this.state.sessions[s.token];
    if (idle.length > 0) this.save();
    return idle.length;
  }
}
