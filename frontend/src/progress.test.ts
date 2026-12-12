import { describe, expect, it } from "vitest";
import { activeStep, applyStep, formatElapsed, isStuck, STUCK_AFTER_MS, type StepStates } from "./progress";

describe("formatElapsed", () => {
  it.each([
    [0, "0:00"],
    [999, "0:00"],
    [42_000, "0:42"],
    [65_400, "1:05"],
    [600_000, "10:00"],
    [3_723_000, "1:02:03"],
    [-5_000, "0:00"],
  ])("%i ms -> %s", (ms, text) => {
    expect(formatElapsed(ms)).toBe(text);
  });
});

describe("isStuck", () => {
  it("is quiet until a phase has lasted more than 60 s", () => {
    expect(STUCK_AFTER_MS).toBe(60_000);
    expect(isStuck(0)).toBe(false);
    expect(isStuck(60_000)).toBe(false);
    expect(isStuck(60_001)).toBe(true);
  });
});

describe("step tracking", () => {
  const order = ["a", "b", "c"] as const;

  it("restarts the phase clock only when the phase changes", () => {
    let s: StepStates<"a" | "b" | "c"> = {};
    s = applyStep(s, "a", "signing", undefined, 1000);
    s = applyStep(s, "a", "signing", undefined, 5000);
    expect(s.a?.since).toBe(1000);
    s = applyStep(s, "a", "confirming", undefined, 9000);
    expect(s.a?.since).toBe(9000);
  });

  it("keeps the tx hash once known", () => {
    let s: StepStates<"a"> = {};
    s = applyStep(s, "a", "done", "ff", 1);
    s = applyStep(s, "a", "done", undefined, 2);
    expect(s.a?.txHash).toBe("ff");
  });

  it("names the first started step that is not done, with its position", () => {
    let s: StepStates<"a" | "b" | "c"> = {};
    expect(activeStep(order, s)).toBeNull();
    s = applyStep(s, "a", "done", "x", 0);
    s = applyStep(s, "b", "preparing", undefined, 10);
    expect(activeStep(order, s)).toMatchObject({ step: "b", n: 2, state: { phase: "preparing", since: 10 } });
    s = applyStep(s, "b", "done", "y", 20);
    expect(activeStep(order, s)).toBeNull();
  });
});
