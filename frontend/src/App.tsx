import { useCallback, useEffect, useMemo, useState } from "react";
import { readVaultState, type VaultState } from "@agentvault/off-chain";
import { config } from "./config";
import { buildProvider } from "./provider";
import { installedWallets, useWallet } from "./wallet";
import { exportDeployments, listDeployments, removeDeployment } from "./deployments";
import { LiveDemo } from "./views/LiveDemo";
import { CreateVault } from "./views/CreateVault";
import { Dashboard } from "./views/Dashboard";
import { AgentSimulator } from "./views/AgentSimulator";
import { OwnerControls } from "./views/OwnerControls";
import {
  agentPayment, applyRevoke, closeVault, createVaultFlow, proposeRevoke,
  vaultActivity, type ActivityItem, type Provider,
} from "./vaultService";

const POLL_MS = 20_000;

const TABS = ["Create vault", "Dashboard", "Agent simulator", "Owner controls"] as const;

const STEPS = [
  { n: "1", title: "Owner sets the rules", text: "Budget, approved recipients and a fee cap, locked into a vault." },
  { n: "2", title: "Agent pays on its own", text: "Your AI agent signs payments with no human in the loop." },
  { n: "3", title: "Cardano enforces every rule", text: "Scripts on-chain reject anything outside the rules." },
];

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
  const [activity, setActivity] = useState<ActivityItem[] | null>(null);
  const [now, setNow] = useState(Date.now());
  const [stateError, setStateError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const selectedKey = selected?.id ?? null;

  const reload = useCallback(async () => {
    if (!prov || !selected) return;
    setLoading(true);
    try {
      setState(await readVaultState(prov, selected.deployment));
      setActivity(await vaultActivity(prov, selected.deployment));
      setStateError(null);
    } catch (e) {
      setStateError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prov, selectedKey]);

  useEffect(() => {
    setState(null); setActivity(null); setStateError(null);
    void reload();
    const t = setInterval(() => void reload(), POLL_MS);
    const c = setInterval(() => setNow(Date.now()), 30_000);
    return () => { clearInterval(t); clearInterval(c); };
  }, [reload]);

  const ownerReady = !!connected && connected.networkOk && !!prov;
  const wallets = installedWallets();
  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([exportDeployments()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "agentvault-deployments.json"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <header className="topbar">
        <div className="container bar">
          <a className="brand" href="#top"><span className="logo" aria-hidden="true" />AgentVault</a>
          <nav className="links">
            <a href="#demo">Live demo</a>
            <a href="#owner">Create your vault</a>
          </nav>
          {connected ? (
            <div className="row">
              <span className="chip ok">{connected.adaBalance} ADA</span>
              <code title={connected.address}>{connected.address.slice(0, 14)}...</code>
              <button className="ghost" onClick={disconnect}>Disconnect</button>
            </div>
          ) : (
            <div className="row">
              {wallets.map((w) => <button key={w.id} onClick={() => connect(w.id)}>Connect {w.name}</button>)}
            </div>
          )}
        </div>
      </header>

      <main id="top">
        <section className="hero container">
          <span className="eyebrow">Programmable spending limits on Cardano</span>
          <h1>Give your AI agent a wallet it can&apos;t drain.</h1>
          <p className="lead">AgentVault holds your funds under rules enforced by the blockchain itself, so an agent can pay for things without ever being trusted with everything.</p>
          <div className="row wrap">
            <a className="btn primary" href="#demo">See the live vault</a>
            <a className="btn" href="#owner">Create your own</a>
          </div>
          <ol className="how">
            {STEPS.map((s) => (
              <li key={s.n}><span className="num">{s.n}</span><div><strong>{s.title}</strong><p>{s.text}</p></div></li>
            ))}
          </ol>
        </section>

        <div className="container">
          {config.network !== "preprod" && <p className="notice error">VITE_NETWORK must be preprod.</p>}
          <LiveDemo provider={prov} providerError={provider.ok ? undefined : provider.error} />

          <section className="section" id="owner">
            <div className="section-head">
              <div>
                <span className="eyebrow">Owner area</span>
                <h2>Create and manage your own vault</h2>
                <p className="muted">Requires a Cardano wallet on the Preprod test network.</p>
              </div>
            </div>
            {!connected && wallets.length === 0 && (
              <div className="card callout">
                <h3>You need a wallet to create a vault</h3>
                <p className="muted">To create your own vault, install Lace or Eternl and switch it to Preprod, then reload this page.</p>
                <div className="row wrap">
                  <a className="btn" href="https://www.lace.io" target="_blank" rel="noreferrer">Get Lace</a>
                  <a className="btn" href="https://eternl.io" target="_blank" rel="noreferrer">Get Eternl</a>
                </div>
              </div>
            )}
            {!connected && wallets.length > 0 && (
              <div className="card callout">
                <h3>Connect your wallet</h3>
                <p className="muted">Pick a wallet below, set it to Preprod, and the form unlocks.</p>
                <div className="row wrap">{wallets.map((w) => <button key={w.id} className="primary" onClick={() => connect(w.id)}>Connect {w.name}</button>)}</div>
              </div>
            )}
            {connected && !connected.networkOk && <p className="notice error">Your wallet is not on Preprod. Switch network in the wallet and reconnect.</p>}
            {error && <p className="notice error">{error}</p>}

            <div className="card">
              <div className="tabs" role="tablist">
                {TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? "tab active" : "tab"} onClick={() => setTab(t)}>{t}</button>)}
              </div>
              {deployments.length > 0 && (
                <div className="row wrap vaultbar">
                  <span className="muted small">Your vault</span>
                  <select value={selected?.id} onChange={(e) => setSelectedId(e.target.value)}>
                    {deployments.map((d) => <option key={d.id} value={d.id}>{d.vaultAddress.slice(0, 24)}...</option>)}
                  </select>
                  <button className="ghost" onClick={exportJson}>Export JSON</button>
                  {selected && <button className="ghost" onClick={() => { removeDeployment(selected.id); refresh(); }}>Forget</button>}
                </div>
              )}
              {tab === "Create vault" && (
                <CreateVault disabled={!ownerReady}
                  onCreate={async (policy, onStep) => {
                    const v = await createVaultFlow({ provider: prov!, wallet: connected!.wallet, ownerAddress: connected!.address, policy, onStep });
                    refresh(); setSelectedId(v.id);
                    return v;
                  }} />
              )}
              {tab === "Dashboard" && <Dashboard vault={selected} state={state} activity={activity} error={stateError} loading={loading} now={now} onRefresh={reload} />}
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
            </div>
          </section>
        </div>
      </main>
      <footer className="foot container">AgentVault runs on Cardano Preprod, a test network. No real funds.</footer>
    </>
  );
}
