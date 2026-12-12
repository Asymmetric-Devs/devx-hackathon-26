import type { Key } from "./i18n";

export type TimelineKind = "accepted" | "blocked" | "neutral";

type T = (k: Key, vars?: Record<string, string | number>) => string;

const KIND_KEY: Record<TimelineKind, Key> = { accepted: "tlAccepted", blocked: "tlBlocked", neutral: "tlOther" };

/** The small gray line above a timeline entry, e.g. "Payment accepted · 3 Dec, 10:42". */
export function timelineMeta(kind: TimelineKind, time: string, t: T): string {
  const label = t(KIND_KEY[kind]);
  return time ? `${label} · ${time}` : label;
}
