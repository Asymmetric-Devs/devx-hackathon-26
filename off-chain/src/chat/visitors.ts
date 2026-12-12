import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import type { VaultDeployment } from "../vault.js";

// Per-visitor vaults: a visitor holds a session token; the server maps it to a
// vault and that vault's own agent key. Keys never leave the server.

export type Visitor = {
  /** Stable id of the vault (its wallet seed); also the mutex key. */
  id: string;
  deployment: VaultDeployment;
  /** The agent's own freshly generated key. Server-side only. */
  agentMnemonic: string[];
  createdAt: number;
};

export type Session = {
  token: string;
  visitor: Visitor;
  createdAt: number;
  lastActiveAt: number;
};

export type PoolState = {
  /** Ready-made vaults nobody has claimed. */
  pool: Visitor[];
  sessions: Record<string, Session>;
  /** Tokens waiting for a vault, in order. */
  waiting: string[];
};

export const emptyState = (): PoolState => ({ pool: [], sessions: {}, waiting: [] });

export type StateStorage = { load(): PoolState; save(state: PoolState): void };

export function memoryStorage(initial: PoolState = emptyState()): StateStorage & { state: PoolState } {
  const box = { state: structuredClone(initial) };
  return {
    get state() {
      return box.state;
    },
    load: () => structuredClone(box.state),
    save: (s) => {
      box.state = structuredClone(s);
    },
  } as StateStorage & { state: PoolState };
}

/** JSON file storage (written atomically, owner-readable only). Holds agent keys: keep it out of git. */
export function fileStorage(path: string): StateStorage {
  return {
    load() {
      if (!existsSync(path)) return emptyState();
      try {
        const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<PoolState>;
        return { pool: raw.pool ?? [], sessions: raw.sessions ?? {}, waiting: raw.waiting ?? [] };
      } catch {
        return emptyState();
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

export const newToken = () => randomBytes(24).toString("base64url");

export type Claim =
  | { status: "ready"; session: Session }
  | { status: "preparing"; position: number }
  | { status: "full" };

export type PoolOptions = {
  storage: StateStorage;
  /** Creates one fresh vault (sponsor pays). */
  create: () => Promise<Visitor>;
  size: number;
  /** Cap on vaults in use at once (claimed sessions). */
  maxLive: number;
  now?: () => number;
  log?: (line: string) => void;
};

/** A warm pool of ready vaults with serialized background refill. */
export class VaultPool {
  private state: PoolState;
  private running: Promise<void> | null = null;
  private dirty = false;
  private now: () => number;

  constructor(private opts: PoolOptions) {
    this.state = opts.storage.load();
    this.now = opts.now ?? Date.now;
  }

  private save() {
    this.opts.storage.save(this.state);
  }

  get capacity(): number {
    return this.opts.maxLive;
  }
  readyCount(): number {
    return this.state.pool.length;
  }
  waitingCount(): number {
    return this.state.waiting.length;
  }
  liveCount(): number {
    return Object.keys(this.state.sessions).length;
  }
  sessions(): Session[] {
    return Object.values(this.state.sessions);
  }

  /** True while the pool is below its target (or visitors wait): only then does a refill touch the chain. */
  needsRefill(): boolean {
    return this.state.pool.length < this.opts.size + this.state.waiting.length;
  }

  /** Hand a vault to a new session at once, or queue it while the pool is empty. */
  claim(token: string): Claim {
    if (this.liveCount() + this.state.waiting.length >= this.opts.maxLive) return { status: "full" };
    const visitor = this.state.pool.shift();
    if (!visitor) {
      this.state.waiting.push(token);
      this.save();
      this.refill();
      return { status: "preparing", position: this.state.waiting.length };
    }
    const t = this.now();
    const session: Session = { token, visitor, createdAt: t, lastActiveAt: t };
    this.state.sessions[token] = session;
    this.save();
    this.refill();
    return { status: "ready", session };
  }

  /** The session of a token, or its place in the queue, or undefined when unknown. */
  lookup(token: string): Claim | undefined {
    const session = this.state.sessions[token];
    if (session) return { status: "ready", session };
    const i = this.state.waiting.indexOf(token);
    return i >= 0 ? { status: "preparing", position: i + 1 } : undefined;
  }

  touch(token: string): void {
    const s = this.state.sessions[token];
    if (!s) return;
    s.lastActiveAt = this.now();
    this.save();
  }

  remove(token: string): void {
    delete this.state.sessions[token];
    this.save();
  }

  /** Background refill: keep `size` ready and serve waiting tokens. Never throws. */
  refill(): Promise<void> {
    this.dirty = true;
    if (!this.running) {
      this.running = this.loop().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  private assignWaiting() {
    while (this.state.waiting.length > 0 && this.state.pool.length > 0) {
      const token = this.state.waiting.shift()!;
      const visitor = this.state.pool.shift()!;
      const t = this.now();
      this.state.sessions[token] = { token, visitor, createdAt: t, lastActiveAt: t };
    }
  }

  private async loop() {
    while (this.dirty) {
      this.dirty = false;
      this.assignWaiting();
      this.save();
      while (this.state.pool.length < this.opts.size + this.state.waiting.length) {
        try {
          this.state.pool.push(await this.opts.create());
        } catch (error) {
          this.opts.log?.(`vault creation failed: ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
          return; // retried on the next claim or timer tick
        }
        this.assignWaiting();
        this.save();
      }
    }
  }
}

/**
 * How long to wait before the next background refill check. A full pool needs
 * no chain reads at all, so it is checked rarely; a short pool (or a failed
 * creation) is retried sooner, because each retry builds a tx and reads the
 * sponsor's UTxOs from the provider.
 */
export const REFILL_SHORT_MS = 2 * 60_000;
export const REFILL_FULL_MS = 5 * 60_000;
export const refillDelayMs = (pool: Pick<VaultPool, "needsRefill">): number => (pool.needsRefill() ? REFILL_SHORT_MS : REFILL_FULL_MS);
