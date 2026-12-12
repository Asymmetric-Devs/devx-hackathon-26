import { describe, it, expect } from "vitest";
import { parseRoute } from "./route";

describe("parseRoute", () => {
  it("maps known hashes", () => {
    expect(parseRoute("#/agent")).toBe("agent");
    expect(parseRoute("#/console")).toBe("console");
    expect(parseRoute("#/")).toBe("welcome");
  });
  it("falls back to welcome for empty and unknown hashes", () => {
    expect(parseRoute("")).toBe("welcome");
    expect(parseRoute("#")).toBe("welcome");
    expect(parseRoute("#how")).toBe("welcome");
    expect(parseRoute("#/nope")).toBe("welcome");
  });
  it("tolerates a trailing slash", () => expect(parseRoute("#/agent/")).toBe("agent"));
});
