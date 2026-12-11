import type { Session, VaultPool } from "./visitors.js";

/** Sessions idle for longer than `idleMs`. Pure. */
export function selectIdle(sessions: Session[], now: number, idleMs: number): Session[] {
  return sessions.filter((s) => now - s.lastActiveAt > idleMs);
}

/** Close idle visitor vaults (the sponsor is their owner) and drop their sessions. Returns the closed tokens. */
export async function runCleanup(args: {
  pool: VaultPool;
  idleMs: number;
  close: (session: Session) => Promise<void>;
  now?: () => number;
  log?: (line: string) => void;
}): Promise<string[]> {
  const idle = selectIdle(args.pool.sessions(), (args.now ?? Date.now)(), args.idleMs);
  const closed: string[] = [];
  for (const session of idle) {
    try {
      await args.close(session);
      args.pool.remove(session.token);
      closed.push(session.token);
    } catch (error) {
      // Keep the session: the next run retries it.
      args.log?.(`cleanup failed for ${session.visitor.id.slice(0, 8)}: ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
    }
  }
  return closed;
}
