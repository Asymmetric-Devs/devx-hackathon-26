import { describe, expect, it } from "vitest";
import { txVisible, type TxWatchProvider } from "./txWatch";

const notFound = () => Promise.reject(new Error("404"));

describe("txVisible", () => {
  it("sees the tx among the owner's address UTxOs while /txs/{hash} still 404s", async () => {
    const p: TxWatchProvider = {
      fetchUTxOs: notFound,
      fetchTxInfo: notFound,
      fetchAddressUTxOs: async () => [{ input: { txHash: "abc" } }],
    };
    expect(await txVisible(p, "abc", ["addr_test1owner"])).toBe(true);
  });

  it("sees it through the tx endpoint alone", async () => {
    const p: TxWatchProvider = { fetchUTxOs: async () => [{}], fetchAddressUTxOs: async () => [] };
    expect(await txVisible(p, "abc")).toBe(true);
  });

  it("is false while no view has it", async () => {
    const p: TxWatchProvider = { fetchUTxOs: notFound, fetchTxInfo: notFound, fetchAddressUTxOs: async () => [{ input: { txHash: "old" } }] };
    expect(await txVisible(p, "abc", ["addr_test1owner"])).toBe(false);
  });
});
