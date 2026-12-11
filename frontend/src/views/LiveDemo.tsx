import { useCallback, useEffect, useState } from "react";
import { deriveVault, readVaultState, type VaultState } from "@agentvault/off-chain";
import { demoDeployment } from "../demo";
import { vaultActivity, type ActivityItem, type Provider } from "../vaultService";

const POLL_MS = 20_000;
export const demoVaultAddress = deriveVault(demoDeployment).wallet.address;

/** Live read of the bundled Preprod demo vault. Needs a provider, never a wallet. */
export function useDemoVault(provider: Provider | null) {
  const [state, setState] = useState<VaultState | null>(null);
  const [activity, setActivity] = useState<ActivityItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now());

  const reload = useCallback(async () => {
    if (!provider) return;
    setLoading(true);
    try {
      setState(await readVaultState(provider, demoDeployment));
      setError(null);
      setActivity(await vaultActivity(provider, demoDeployment));
    } catch (e) {
      setError(`Could not read the demo vault: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLoading(false);
    }
  }, [provider]);

  useEffect(() => {
    void reload();
    const t = setInterval(() => void reload(), POLL_MS);
    const c = setInterval(() => setNow(Date.now()), 30_000);
    return () => { clearInterval(t); clearInterval(c); };
  }, [reload]);

  return { state, activity, error, loading, now, reload };
}

export function MissingProvider({ message }: { message?: string }) {
  return (
    <div className="vcard setup">
      <div className="vcard-title">Live vault unavailable</div>
      <p>{message ?? "No chain data source is configured."}</p>
      <ol>
        <li>Create a free Preprod project key at blockfrost.io.</li>
        <li>Put it in <code>frontend/.env</code> as <code>VITE_BLOCKFROST_PROJECT_ID=...</code></li>
        <li>Restart the dev server.</li>
      </ol>
    </div>
  );
}
