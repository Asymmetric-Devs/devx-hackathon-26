import { describe, it, expect } from "vitest";
import { en, es, makeT, ruleText, localizeReason } from "./i18n";

describe("dictionaries", () => {
  it("have the same keys", () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  });
  it("have no empty strings", () => {
    for (const d of [en, es]) for (const [k, v] of Object.entries(d)) expect(v.trim(), k).not.toBe("");
  });
  it("use the same placeholders in both languages", () => {
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(ph(es[k]), k).toEqual(ph(en[k]));
  });
});

describe("helpers", () => {
  it("interpolates", () => expect(makeT("es")("queuePos", { n: 3 })).toContain("3"));
  it("maps a blocked rule to plain text", () => {
    expect(ruleText(makeT("es"), "allowList", "x").rule).toBe("Lista de permitidos");
    expect(ruleText(makeT("en"), "weird", "server says").reason).toBe("server says");
  });
  it("localizes known on-chain reasons", () => {
    expect(localizeReason(makeT("es"), "Rejected on-chain: recipient not on the allow list.")).toContain("lista de permitidos");
  });
});
