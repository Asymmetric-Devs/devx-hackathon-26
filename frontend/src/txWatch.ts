/** The few provider reads used to tell whether a submitted tx is on chain. */
export type TxWatchProvider = {
  fetchUTxOs(txHash: string): Promise<unknown[]>;
  fetchTxInfo?(txHash: string): Promise<unknown>;
  fetchAddressUTxOs(address: string): Promise<{ input: { txHash: string } }[]>;
};

const truthy = async (check: () => Promise<boolean>): Promise<true> => {
  if (await check()) return true;
  throw new Error("not yet");
};

/**
 * Whether the provider shows `txHash` through ANY of its views. Blockfrost
 * indexes them at different speeds: on Preprod, `/txs/{hash}/utxos` was seen
 * answering 404 for minutes after the tx was already listed among the
 * owner's address UTxOs. The next step only reads address UTxOs, so seeing
 * the tx there is enough to go on.
 */
export async function txVisible(provider: TxWatchProvider, txHash: string, addresses: string[] = []): Promise<boolean> {
  const checks: Promise<true>[] = [
    truthy(async () => (await provider.fetchUTxOs(txHash)).length > 0),
    ...addresses.map((a) => truthy(async () => (await provider.fetchAddressUTxOs(a)).some((u) => u.input.txHash === txHash))),
  ];
  if (typeof provider.fetchTxInfo === "function") {
    const info = provider.fetchTxInfo.bind(provider);
    checks.push(truthy(async () => !!(await info(txHash))));
  }
  try {
    return await Promise.any(checks);
  } catch {
    return false;
  }
}
