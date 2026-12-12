const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type UtxoLister = { getUtxos(): Promise<{ input: { txHash: string } }[]> };

/**
 * Wait until the browser wallet itself lists an output of `txHash`. The chain
 * indexer can see a confirmed tx before the wallet (Lace) refreshes its own
 * UTxO set; building the next tx before that makes the wallet offer inputs
 * the previous tx already spent, and the ledger refuses it. Gives up quietly
 * after `timeoutMs` (a tx with no change back to the wallet never shows up).
 */
export async function waitForWalletToSee(wallet: UtxoLister, txHash: string, timeoutMs = 120_000, pollMs = 3000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await wallet.getUtxos()).some((u) => u.input.txHash === txHash)) return true;
    } catch {
      // wallet busy; ask again
    }
    await wait(pollMs);
  }
  return false;
}

/** An error's message plus its cause (where MeshJS keeps the ledger's own reason). */
export function errorText(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const cause = (e as { cause?: unknown }).cause;
  if (cause === undefined || cause === null) return e.message;
  let why: string;
  if (cause instanceof Error) why = cause.message;
  else if (typeof cause === "string") why = cause;
  else { try { why = JSON.stringify(cause); } catch { why = String(cause); } }
  return `${e.message} — ${why.slice(0, 600)}`;
}
