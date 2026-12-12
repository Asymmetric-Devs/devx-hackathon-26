import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { visiblePoll, type PollDoc } from "./poll";

function fakeDoc(hidden = false) {
  const listeners: (() => void)[] = [];
  const doc = {
    hidden,
    addEventListener: (_: "visibilitychange", l: () => void) => void listeners.push(l),
    removeEventListener: (_: "visibilitychange", l: () => void) => void listeners.splice(listeners.indexOf(l), 1),
  } satisfies PollDoc;
  return { doc, listeners, setHidden(h: boolean) { doc.hidden = h; listeners.slice().forEach((l) => l()); } };
}

describe("visiblePoll", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("calls on every interval while the tab is visible", () => {
    const f = fakeDoc(); const fn = vi.fn();
    visiblePoll(fn, 60_000, f.doc);
    vi.advanceTimersByTime(180_000);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("skips ticks while hidden and refreshes once when visible again", () => {
    const f = fakeDoc(); const fn = vi.fn();
    visiblePoll(fn, 60_000, f.doc);
    f.setHidden(true);
    vi.advanceTimersByTime(300_000);
    expect(fn).not.toHaveBeenCalled();
    f.setHidden(false);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not refresh when the tab goes hidden", () => {
    const f = fakeDoc(); const fn = vi.fn();
    visiblePoll(fn, 60_000, f.doc);
    f.setHidden(true);
    expect(fn).not.toHaveBeenCalled();
  });

  it("stops everything on cleanup", () => {
    const f = fakeDoc(); const fn = vi.fn();
    const stop = visiblePoll(fn, 60_000, f.doc);
    stop();
    vi.advanceTimersByTime(300_000);
    f.setHidden(false);
    expect(fn).not.toHaveBeenCalled();
    expect(f.listeners).toHaveLength(0);
  });
});
