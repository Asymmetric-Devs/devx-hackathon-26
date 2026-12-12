/** The slice of `document` the poller needs (so tests can fake it). */
export interface PollDoc {
  hidden: boolean;
  addEventListener(type: "visibilitychange", l: () => void): void;
  removeEventListener(type: "visibilitychange", l: () => void): void;
}

/**
 * Call `fn` every `ms`, but only while the tab is visible, and once more as
 * soon as it becomes visible again. Hidden tabs cost no provider requests.
 * Returns the cleanup.
 */
export function visiblePoll(fn: () => void, ms: number, doc: PollDoc = document): () => void {
  const timer = setInterval(() => { if (!doc.hidden) fn(); }, ms);
  const onVisible = () => { if (!doc.hidden) fn(); };
  doc.addEventListener("visibilitychange", onVisible);
  return () => {
    clearInterval(timer);
    doc.removeEventListener("visibilitychange", onVisible);
  };
}
