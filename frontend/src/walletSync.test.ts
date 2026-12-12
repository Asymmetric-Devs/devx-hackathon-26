import { describe, expect, it } from "vitest";
import { errorText, waitForWalletToSee } from "./walletSync";

describe("waitForWalletToSee", () => {
  it("waits until the wallet lists an output of the tx", async () => {
    let calls = 0;
    const wallet = {
      getUtxos: async () => (++calls < 3 ? [{ input: { txHash: "old" } }] : [{ input: { txHash: "new" } }]),
    };
    expect(await waitForWalletToSee(wallet, "new", 1000, 1)).toBe(true);
    expect(calls).toBe(3);
  });

  it("gives up quietly when the tx never shows", async () => {
    const wallet = { getUtxos: async () => [{ input: { txHash: "old" } }] };
    expect(await waitForWalletToSee(wallet, "new", 20, 1)).toBe(false);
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
