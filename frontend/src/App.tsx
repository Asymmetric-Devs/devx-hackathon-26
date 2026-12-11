import { useCallback, useEffect, useMemo, useState } from "react";
import { readVaultState, type VaultState } from "@agentvault/off-chain";
import { config } from "./config";
import { buildProvider } from "./provider";
import { installedWallets, useWallet } from "./wallet";
import { exportDeployments, listDeployments, removeDeployment } from "./deployments";
import { CreateVault } from "./views/CreateVault";
import { Dashboard } from "./views/Dashboard";
import { AgentSimulator } from "./views/AgentSimulator";
import { OwnerControls } from "./views/OwnerControls";
import {
  agentPayment, applyRevoke, closeVault, createVaultFlow, proposeRevoke, vaultHistory,
  type HistoryItem, type Provider,
} from "./vaultService";

const POLL_MS = 20_000;

const TABS = ["Create vault", "Dashboard", "Agent simulator", "Owner controls"] as const;

export function App() {
  const provider = useMemo(() => buildProvider(), []);
  const { connected, error, connect, disconnect } = useWallet();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Create vault");
  const [deployments, setDeployments] = useState(listDeployments);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = deployments.find((d) => d.id === selectedId) ?? deployments[0] ?? null;

  const refresh = () => setDeployments(listDeployments());
  const prov: Provider | null = provider.ok ? (provider.provider as Provider) : null;

  const [state, setState] = useState<VaultState | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [stateError, setStateError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const selectedKey = selected?.id ?? null;

  const reload = useCallback(async () => {
    if (!prov || !selected) return;
    setLoading(true);
    try {
      setState(await readVaultState(prov, selected.deployment));
      setHistory(await vaultHistory(prov, selected.vaultAddress));
      setStateError(null);
    } catch (e) {
      setStateError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prov, selectedKey]);

  useEffect(() => {
    setState(null); setHistory([]); setStateError(null);
    void reload();
    const t = setInterval(() => void reload(), POLL_MS);
    return () => clearInterval(t);
  }, [reload]);

  const ownerReady = !!connected && connected.networkOk && !!prov;
  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([exportDeployments()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "agentvault-deployments.json"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main>
      <header>
        <h1>AgentVault</h1>
        {connected ? (
          <div>
            <code>{connected.address.slice(0, 20)}...</code> {connected.adaBalance} ADA{" "}
            <button onClick={disconnect}>Disconnect</button>
          </div>
        ) : (
          <div>
            {installedWallets().map((w) => <button key={w.id} onClick={() => connect(w.id)}>{w.name}</button>)}
            {installedWallets().length === 0 && <span>No CIP-30 wallet found.</span>}
          </div>
        )}
      </header>
      {!provider.ok && <p className="error banner">{provider.error}</p>}
      {config.network !== "preprod" && <p className="error banner">VITE_NETWORK must be preprod.</p>}
      {connected && !connected.networkOk && <p className="error banner">Wallet is not on Preprod. Switch network.</p>}
      {error && <p className="error banner">{error}</p>}
      <nav>{TABS.map((t) => <button key={t} className={t === tab ? "active" : ""} onClick={() => setTab(t)}>{t}</button>)}</nav>
      {deployments.length > 0 && (
        <p>
          Vault{" "}
          <select value={selected?.id} onChange={(e) => setSelectedId(e.target.value)}>
            {deployments.map((d) => <option key={d.id} value={d.id}>{d.vaultAddress.slice(0, 24)}...</option>)}
          </select>{" "}
          <button onClick={exportJson}>Export JSON</button>{" "}
          {selected && <button onClick={() => { removeDeployment(selected.id); refresh(); }}>Forget</button>}
        </p>
      )}
      {tab === "Create vault" && (
        <CreateVault disabled={!ownerReady}
          onCreate={async (policy, onStep) => {
            const v = await createVaultFlow({ provider: prov!, wallet: connected!.wallet, ownerAddress: connected!.address, policy, onStep });
            refresh(); setSelectedId(v.id);
            return v;
          }} />
      )}
      {tab === "Dashboard" && <Dashboard vault={selected} state={state} history={history} error={stateError} loading={loading} onRefresh={reload} />}
      {tab === "Agent simulator" && (
        <AgentSimulator vault={selected} disabled={!prov}
          onPay={async (kind) => {
            const r = await agentPayment({ provider: prov!, stored: selected!, kind });
            void reload();
            return r;
          }} />
      )}
      {tab === "Owner controls" && (
        <OwnerControls vault={selected} state={state} disabled={!ownerReady} onDone={() => void reload()}
          onPropose={() => proposeRevoke(prov!, connected!.wallet, selected!.deployment)}
          onApply={() => applyRevoke(prov!, connected!.wallet, selected!.deployment)}
          onClose={() => closeVault(prov!, connected!.wallet, selected!.deployment)} />
      )}
    </main>
  );
}

