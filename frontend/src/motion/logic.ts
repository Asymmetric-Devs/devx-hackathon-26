import type { ActivityItem } from "../vaultService";

/** True when the visitor asked the system for less motion. */
export function prefersReducedMotion(win: Pick<Window, "matchMedia"> | undefined = typeof window === "undefined" ? undefined : window): boolean {
  if (!win || typeof win.matchMedia !== "function") return false;
  return win.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export type MotionMode = "animated" | "static";
/** Reduced motion shows the finished state and plays nothing. */
export const motionMode = (reduced: boolean): MotionMode => (reduced ? "static" : "animated");

/** The text typed so far and the rest (kept in the layout, hidden) so the box never resizes. */
export function typedSlice(text: string, count: number): [shown: string, rest: string] {
  const n = Math.max(0, Math.min(text.length, Math.floor(count)));
  return [text.slice(0, n), text.slice(n)];
}

export interface BudgetStep {
  amount: number;
  /** Running total after this payment (unchanged when blocked). */
  total: number;
  status: "accepted" | "blocked";
}

/** Sample payments against a budget: each one that still fits is accepted, the first that does not is blocked. */
export function budgetSteps(limit: number, amounts: readonly number[]): BudgetStep[] {
  let total = 0;
  return amounts.map((amount) => {
    if (total + amount > limit) return { amount, total, status: "blocked" as const };
    total += amount;
    return { amount, total, status: "accepted" as const };
  });
}

export interface DemoStats {
  accepted: number;
  blocked: number;
  /** Lovelace paid out to recipients. */
  moved: bigint;
  /** How many transactions were looked at. */
  sample: number;
}

/** Counts from the demo vault's real activity. Settlements and vault setup are not payments. */
export function demoStats(activity: readonly ActivityItem[] | null): DemoStats | null {
  if (activity === null) return null;
  let accepted = 0, blocked = 0, moved = 0n;
  for (const a of activity) {
    const s = a.summary;
    if (!s) continue;
    if (s.kind === "failed") blocked += 1;
    else if (s.kind === "payment" && s.to && s.lovelace > 0n) { accepted += 1; moved += s.lovelace; }
  }
  return { accepted, blocked, moved, sample: activity.length };
}

/** Ids of rows that were not in the previous list (new activity after a refresh). Empty on the first load. */
export function newRowIds(prev: ReadonlySet<string> | null, ids: readonly string[]): string[] {
  if (prev === null) return [];
  return ids.filter((id) => !prev.has(id));
}

export type Verdict = "pass" | "block";
export type RuleId = "allow" | "budget" | "fee";
export interface GateScenario { amount: string; target: "sup" | "str"; verdict: Verdict; rule?: RuleId }

/** The hero loop: what the agent tries and how the gate answers. An illustration, not data. */
export const HERO_SCENARIOS: readonly GateScenario[] = [
  { amount: "2 ADA", target: "sup", verdict: "pass" },
  { amount: "50 ADA", target: "str", verdict: "block", rule: "allow" },
  { amount: "5 ADA", target: "sup", verdict: "pass" },
  { amount: "90 ADA", target: "sup", verdict: "block", rule: "budget" },
  { amount: "3 ADA", target: "sup", verdict: "block", rule: "fee" },
];

/** Which of the four rule lamps a blocking rule lights: budget, allow list, fee cap, protocol fee. */
export const RULE_LAMP: Record<RuleId, number> = { budget: 0, allow: 1, fee: 2 };
