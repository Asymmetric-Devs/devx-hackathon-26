import { useMemo, useState } from "react";
import { config } from "./config";
import { buildProvider } from "./provider";
import { installedWallets, useWallet } from "./wallet";
import { exportDeployments, listDeployments, removeDeployment } from "./deployments";
import { CreateVault } from "./views/CreateVault";
import { Dashboard } from "./views/Dashboard";
import { AgentSimulator } from "./views/AgentSimulator";
import { OwnerControls } from "./views/OwnerControls";

const TABS = ["Create vault", "Dashboard", "Agent simulator", "Owner controls"] as const;

export function App() {
  const provider = useMemo(() => buildProvider(), []);
  const { connected, error, connect, disconnect } = useWallet();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Create vault");
  const [deployments, setDeployments] = useState(listDeployments);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = deployments.find((d) => d.id === selectedId) ?? deployments[0] ?? null;

  const refresh = () => setDeployments(listDeployments());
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
        <CreateVault disabled={!connected || !connected.networkOk || !provider.ok}
          onCreate={undefined} />
      )}
      {tab === "Dashboard" && <Dashboard deployment={selected} />}
      {tab === "Agent simulator" && <AgentSimulator deployment={selected} />}
      {tab === "Owner controls" && <OwnerControls deployment={selected} />}
    </main>
  );
}

