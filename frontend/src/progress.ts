/** How long one waiting phase may last before the UI offers the "is Lace locked?" hint. */
export const STUCK_AFTER_MS = 60_000;

export const isStuck = (phaseMs: number): boolean => phaseMs > STUCK_AFTER_MS;

/** `0:42`, `10:05`, `1:02:03`. Whole seconds, never negative. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export type StepPhase = "preparing" | "signing" | "confirming" | "done";
export type StepState = { phase: StepPhase; txHash?: string; since: number };
export type StepStates<S extends string> = Partial<Record<S, StepState>>;

/** Record that `step` entered `phase` at `now`. The phase clock restarts only when the phase changes. */
export function applyStep<S extends string>(prev: StepStates<S>, step: S, phase: StepPhase, txHash: string | undefined, now: number): StepStates<S> {
  const old = prev[step];
  return { ...prev, [step]: { phase, txHash: txHash ?? old?.txHash, since: old?.phase === phase ? old.since : now } };
}

/** The step that is not done yet and has started, if any (with its 1-based position). */
export function activeStep<S extends string>(order: readonly S[], steps: StepStates<S>): { step: S; n: number; state: StepState } | null {
  for (let i = 0; i < order.length; i++) {
    const state = steps[order[i]];
    if (state && state.phase !== "done") return { step: order[i], n: i + 1, state };
  }
  return null;
}
