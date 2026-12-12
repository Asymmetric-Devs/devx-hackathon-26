import { useCallback, useEffect, useState } from "react";
import { deriveVault, readVaultState, type VaultState } from "@agentvault/off-chain";
import { demoDeployment } from "../demo";
import { visiblePoll } from "../poll";
import { useI18n } from "../i18n";
import { vaultActivity, type ActivityItem, type Provider } from "../vaultService";

// Blockfrost budget: ~5 requests per refresh, one visible tab ~300/hour at 60 s. Hidden tabs do not poll.
const POLL_MS = 60_000;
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
    const stop = visiblePoll(() => void reload(), POLL_MS);
    const c = setInterval(() => setNow(Date.now()), 30_000);
    return () => { stop(); clearInterval(c); };
  }, [reload]);

  return { state, activity, error, loading, now, reload };
}

export function MissingProvider({ message }: { message?: string }) {
  const { t } = useI18n();
  return (
    <div className="vcard setup">
      <div className="vcard-title">{t("mpTitle")}</div>
      <p>{message ?? t("mpDefault")}</p>
      <ol>
        <li>{t("mp1")}</li>
        <li>{t("mpPut")} <code>frontend/.env</code> {t("mpAs")} <code>VITE_BLOCKFROST_PROJECT_ID=...</code></li>
        <li>{t("mpRestart")}</li>
      </ol>
    </div>
  );
}
