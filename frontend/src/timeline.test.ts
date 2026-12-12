import { describe, it, expect } from "vitest";
import { makeT } from "./i18n";
import { timelineMeta } from "./timeline";

describe("timelineMeta", () => {
  it("joins the outcome and the time", () => {
    expect(timelineMeta("accepted", "3:04 PM", makeT("en"))).toBe("Payment accepted · 3:04 PM");
    expect(timelineMeta("blocked", "15:04", makeT("es"))).toBe("Bloqueado · 15:04");
  });
  it("drops the separator when there is no time", () => {
    expect(timelineMeta("neutral", "", makeT("en"))).toBe("Activity");
  });
});
