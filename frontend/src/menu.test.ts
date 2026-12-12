import { describe, it, expect } from "vitest";
import { menuNext, trapIndex, truncateMiddle } from "./menu";

describe("menuNext", () => {
  it("toggles open and closed", () => {
    expect(menuNext(false, "toggle")).toBe(true);
    expect(menuNext(true, "toggle")).toBe(false);
  });
  it("closes on Escape, route change, wide screen and outside click", () => {
    for (const ev of ["escape", "route", "wide", "outside"] as const) expect(menuNext(true, ev)).toBe(false);
  });
  it("stays closed when closing events arrive while closed", () => {
    expect(menuNext(false, "escape")).toBe(false);
  });
});

describe("trapIndex", () => {
  it("wraps forward from the last item to the first", () => expect(trapIndex(3, 4, false)).toBe(0));
  it("wraps backward from the first item to the last", () => expect(trapIndex(0, 4, true)).toBe(3));
  it("lets the browser move focus inside the sheet", () => {
    expect(trapIndex(1, 4, false)).toBeNull();
    expect(trapIndex(2, 4, true)).toBeNull();
  });
  it("sends focus in when it is outside the sheet", () => {
    expect(trapIndex(-1, 4, false)).toBe(0);
    expect(trapIndex(-1, 4, true)).toBe(3);
  });
});

describe("truncateMiddle", () => {
  const hash = "ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56aa99";
  it("keeps head and tail with an ellipsis", () => expect(truncateMiddle(hash, 8, 6)).toBe("ab12cd34…56aa99"));
  it("leaves short text alone", () => expect(truncateMiddle("addr1", 8, 6)).toBe("addr1"));
  it("does not grow text that is barely longer than the cut", () => expect(truncateMiddle("0123456789abcd", 8, 6)).toBe("0123456789abcd"));
});
