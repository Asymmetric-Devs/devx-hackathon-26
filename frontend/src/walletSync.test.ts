import { describe, expect, it } from "vitest";
import { chainPayer, errorText } from "./walletSync";

describe("chainPayer", () => {
  class FakeLace {
    #addr = "addr_test1xyz";
    getUtxos() { return Promise.resolve(["stale"]); }
    getCollateral() { return Promise.resolve(["stale"]); }
    getChangeAddress() { return Promise.resolve(this.#addr); }
    signTx(tx: string) { return Promise.resolve(`signed:${tx}`); }
  }

  it("hides the wallet's own UTxO and collateral lists", () => {
    const p = chainPayer(new FakeLace()) as Partial<FakeLace>;
    expect(p.getUtxos).toBeUndefined();
    expect(p.getCollateral).toBeUndefined();
  });

  it("still answers the change address and signs, private fields included", async () => {
    const p = chainPayer(new FakeLace());
    expect(await p.getChangeAddress()).toBe("addr_test1xyz");
    expect(await p.signTx("cbor")).toBe("signed:cbor");
  });
});

describe("errorText", () => {
  it("appends the cause, where the ledger reason lives", () => {
    const e = new Error("refused", { cause: { message: "BadInputsUTxO" } });
    expect(errorText(e)).toContain("BadInputsUTxO");
  });
  it("is the plain message without a cause", () => {
    expect(errorText(new Error("x"))).toBe("x");
  });
});
