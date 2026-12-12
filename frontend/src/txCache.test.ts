import { describe, expect, it, vi } from "vitest";
import { cachedTxInfo, createTxInfoCache } from "./txCache";

describe("cachedTxInfo", () => {
  it("fetches a tx once and serves it from memory afterwards", async () => {
    const fetchTxInfo = vi.fn(async (h: string) => ({ hash: h }));
    const cache = createTxInfoCache();
    const a = await cachedTxInfo({ fetchTxInfo }, "aa", cache);
    const b = await cachedTxInfo({ fetchTxInfo }, "aa", cache);
    expect(a).toBe(b);
    expect(fetchTxInfo).toHaveBeenCalledTimes(1);
  });

  it("only asks for hashes it has not seen", async () => {
    const fetchTxInfo = vi.fn(async (h: string) => ({ hash: h }));
    const cache = createTxInfoCache();
    await Promise.all(["aa", "bb"].map((h) => cachedTxInfo({ fetchTxInfo }, h, cache)));
    await Promise.all(["cc", "aa", "bb"].map((h) => cachedTxInfo({ fetchTxInfo }, h, cache)));
    expect(fetchTxInfo.mock.calls.map((c) => c[0])).toEqual(["aa", "bb", "cc"]);
  });

  it("does not cache a failure, so the next poll retries", async () => {
    const fetchTxInfo = vi.fn()
      .mockRejectedValueOnce(new Error("not indexed"))
      .mockResolvedValueOnce({ hash: "aa" });
    const cache = createTxInfoCache();
    await expect(cachedTxInfo({ fetchTxInfo }, "aa", cache)).rejects.toThrow("not indexed");
    expect(await cachedTxInfo({ fetchTxInfo }, "aa", cache)).toEqual({ hash: "aa" });
  });
});
