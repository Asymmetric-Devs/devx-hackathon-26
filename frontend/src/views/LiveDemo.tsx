import { useCallback, useEffect, useState } from "react";
import { deriveVault, readVaultState, type VaultState } from "@agentvault/off-chain";
import { demoDeployment } from "../demo";
import { vaultActivity, type ActivityItem, type Provider } from "../vaultService";
import { VaultOverview } from "./VaultOverview";

const POLL_MS = 20_000;
const vaultAddress = deriveVault(demoDeployment).wallet.address;

export function LiveDemo({ provider, providerError }: { provider: Provider | null; providerError?: string }) {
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

  return (
    <section className="section" id="demo">
      <div className="section-head">
        <div>
          <span className="eyebrow">Live on Cardano Preprod</span>
          <h2>The demo vault, right now</h2>
          <p className="muted">Read straight from the chain. No wallet needed.</p>
        </div>
      </div>
      <div className="card">
        {provider ? (
          <VaultOverview deployment={demoDeployment} vaultAddress={vaultAddress} state={state} activity={activity}
            error={error} loading={loading} now={now} onRefresh={() => void reload()} />
        ) : (
          <div className="setup">
            <h3>Connect a data source to see the live vault</h3>
            <p className="muted">{providerError ?? "No provider configured."}</p>
            <ol>
              <li>Create a free Preprod project key at blockfrost.io.</li>
              <li>Put it in <code>frontend/.env</code> as <code>VITE_BLOCKFROST_PROJECT_ID=...</code></li>
              <li>Restart the dev server.</li>
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
