/** Confirmed transactions never change: their provider lookups are kept in memory for the page's life. */
export type TxInfoCache<T> = Map<string, T>;

export const createTxInfoCache = <T = unknown>(): TxInfoCache<T> => new Map();

/** `fetchTxInfo(hash)` once per hash. A failed lookup is not cached (the tx may just not be indexed yet). */
export async function cachedTxInfo<T>(
  provider: { fetchTxInfo(hash: string): Promise<T> },
  hash: string,
  cache: TxInfoCache<T>,
): Promise<T> {
  if (cache.has(hash)) return cache.get(hash)!;
  const info = await provider.fetchTxInfo(hash);
  cache.set(hash, info);
  return info;
}
