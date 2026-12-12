/**
 * The browser wallet as a payer that only signs. Lace can keep listing UTxOs
 * that a just-confirmed tx already spent (its own sync lags the chain), so the
 * next creation step would spend them again and the ledger refuses it ("All
 * inputs are spent"). Hiding `getUtxos` and `getCollateral` makes the MeshJS
 * builder read the payer's UTxOs (and pick collateral) through the provider,
 * which is already past the confirmed tx. Change address, network id and
 * signing still come from the wallet.
 */
export function chainPayer<W extends object>(wallet: W): W {
  return new Proxy(wallet, {
    get(target, prop) {
      if (prop === "getUtxos" || prop === "getCollateral") return undefined;
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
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
