import { useCallback, useEffect, useMemo, useState } from "react";
import { readVaultState, type VaultState } from "@agentvault/off-chain";
import { config } from "./config";
import { buildProvider } from "./provider";
import { installedWallets, useWallet } from "./wallet";
import { exportDeployments, listDeployments, removeDeployment } from "./deployments";
import { MissingProvider, demoVaultAddress, useDemoVault } from "./views/LiveDemo";
import { VaultOverview, activityRows } from "./views/VaultOverview";
import { Ledger } from "./components/Ledger";
import { AgentChat } from "./views/AgentChat";
import { Flow } from "./components/Flow";
import { Logo } from "./components/Logo";
import { demoDeployment } from "./demo";
import { rulesLine, shortAddress } from "./insight";
import { CreateVault } from "./views/CreateVault";
import { Dashboard } from "./views/Dashboard";
import { AgentSimulator } from "./views/AgentSimulator";
import { OwnerControls } from "./views/OwnerControls";
import {
  agentPayment, applyRevoke, closeVault, createVaultFlow, proposeRevoke,
  vaultActivity, type ActivityItem, type Provider,
} from "./vaultService";

const POLL_MS = 20_000;

const TABS = ["Create vault", "Vault", "Simulator", "Controls"] as const;
type Tab = (typeof TABS)[number];
const SPEC_URL = "https://github.com/Asymmetric-Devs/devx-hackathon-26/blob/main/spec/agentvault.md";
const REPO_URL = "https://github.com/Asymmetric-Devs/devx-hackathon-26";

export function App() {
  const provider = useMemo(() => buildProvider(), []);
  const { connected, error, connect, disconnect } = useWallet();
  const [tab, setTab] = useState<Tab>("Create vault");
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

  const demo = useDemoVault(prov);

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
      <header className="topbar on-dark">
        <div className="container bar">
          <a className="brand" href="#top" aria-label="agentvault home"><Logo /></a>
          <nav className="links" aria-label="Primary">
            <a href="#top">Overview</a>
            <a href="#console" onClick={() => setTab("Simulator")}>Simulator</a>
            <a href={SPEC_URL} target="_blank" rel="noreferrer">Docs</a>
          </nav>
          <div className="bar-right">
            <span className="net mono"><span className="net-dot" />PREPROD</span>
            {connected ? (
              <button className="wallet" onClick={disconnect} title={`${connected.address}\nClick to disconnect`}>
                <span className="mono">{connected.adaBalance} ADA</span>
                <span className="mono dim">{shortAddress(connected.address)}</span>
              </button>
            ) : wallets.length > 0 ? (
              <button className="wallet-cta" onClick={() => connect(wallets[0].id)}>Connect wallet</button>
            ) : (
              <a className="wallet-cta" href="#console">Connect wallet</a>
            )}
          </div>
        </div>
      </header>

      <main id="top">
        <section className="hero on-dark">
          <div className="container hero-grid">
            <div className="hero-copy">
              <h1>Spending limits for AI agents, enforced by Cardano.</h1>
              <p className="sub">Give an agent a vault, not your wallet. It can pay approved recipients up to a budget, and the chain refuses everything else.</p>
              <p className="rules-line mono">{rulesLine(demoDeployment.policy)}</p>
              <div className="hero-actions">
                <a className="btn primary" href="#console">Create a vault</a>
                <a className="btn-text" href="#ledger">See live activity</a>
              </div>
            </div>
            <div className="hero-card">
              {config.network !== "preprod" && <p className="notice error">VITE_NETWORK must be preprod.</p>}
              {prov ? (
                <VaultOverview deployment={demoDeployment} vaultAddress={demoVaultAddress} state={demo.state}
                  error={demo.error} loading={demo.loading} now={demo.now} onRefresh={() => void demo.reload()} title="Live demo vault" />
              ) : <MissingProvider message={provider.ok ? undefined : provider.error} />}
              <p className="card-foot">Read from Preprod. No wallet needed.</p>
            </div>
          </div>
        </section>

        <section className="section paper tight" id="agent">
          <div className="container">
            <h2>Talk to the agent</h2>
            <p className="section-sub">A real AI agent spends from a test vault of its own. Ask it for a normal payment, then try to talk it into breaking the rules. Even if the AI is tricked, the money is safe.</p>
            <AgentChat />
          </div>
        </section>

        <section className="section paper" id="how">
          <div className="container">
            <h2>How a payment is checked</h2>
            <p className="section-sub">Every payment from the agent runs through four spending rules before the chain accepts it.</p>
            <Flow deployment={demoDeployment} state={demo.state} />
          </div>
        </section>

        <section className="section paper tight" id="ledger">
          <div className="container">
            <div className="section-row">
              <div>
                <h2>Activity</h2>
                <p className="section-sub">Latest transactions on the demo vault. Supplier and Treasury are known addresses.</p>
              </div>
              <a className="btn-text" href={`https://preprod.cardanoscan.io/address/${demoVaultAddress}`} target="_blank" rel="noreferrer">Open on Cardanoscan</a>
            </div>
            {prov ? <Ledger rows={activityRows(demo.activity)} empty="No transactions on this vault yet." /> : <div className="ledger empty">Activity appears here once a chain data source is configured.</div>}
          </div>
        </section>

        <section className="section paper console-section" id="console">
          <div className="container">
            <h2>Owner console</h2>
            <p className="section-sub">Create and manage your own vault. Needs a Cardano wallet on Preprod.</p>
            <div className="console">
              <nav className="console-nav" aria-label="Owner console" role="tablist">
                {TABS.map((t) => (
                  <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? "navitem active" : "navitem"} onClick={() => setTab(t)}>{t}</button>
                ))}
              </nav>
              <div className="console-body">
                {!connected && wallets.length === 0 && (
                  <div className="gate">
                    <strong>A Preprod wallet is required to create a vault.</strong>
                    <p>Install a CIP-30 wallet, switch it to the Preprod network, then reload this page. The live demo above needs nothing.</p>
                    <div className="row wrap">
                      <a className="btn" href="https://www.lace.io" target="_blank" rel="noreferrer">Install Lace</a>
                      <a className="btn" href="https://eternl.io" target="_blank" rel="noreferrer">Install Eternl</a>
                    </div>
                  </div>
                )}
                {!connected && wallets.length > 0 && (
                  <div className="gate">
                    <strong>Connect a wallet to unlock the forms.</strong>
                    <p>Set it to Preprod first. The live demo above needs no wallet.</p>
                    <div className="row wrap">{wallets.map((w) => <button key={w.id} className="primary" onClick={() => connect(w.id)}>Connect {w.name}</button>)}</div>
                  </div>
                )}
                {connected && !connected.networkOk && <p className="notice error">Your wallet is not on Preprod. Switch network in the wallet and reconnect.</p>}
                {error && <p className="notice error">{error}</p>}

                <div className="console-head">
                  <h3>{tab}</h3>
                  {deployments.length > 0 && (
                    <div className="row wrap vaultbar">
                      <select aria-label="Your vault" className="mono" value={selected?.id} onChange={(e) => setSelectedId(e.target.value)}>
                        {deployments.map((d) => <option key={d.id} value={d.id}>{shortAddress(d.vaultAddress)}</option>)}
                      </select>
                      <button className="ghost small" onClick={exportJson}>Export JSON</button>
                      {selected && <button className="ghost small" onClick={() => { removeDeployment(selected.id); refresh(); }}>Forget</button>}
                    </div>
                  )}
                </div>
                {tab === "Create vault" && (
                  <CreateVault disabled={!ownerReady}
                    onCreate={async (policy, onStep) => {
                      const v = await createVaultFlow({ provider: prov!, wallet: connected!.wallet, ownerAddress: connected!.address, policy, onStep });
                      refresh(); setSelectedId(v.id);
                      return v;
                    }} />
                )}
                {tab === "Vault" && <Dashboard vault={selected} state={state} activity={activity} error={stateError} loading={loading} now={now} onRefresh={reload} />}
                {tab === "Simulator" && (
                  <AgentSimulator vault={selected} disabled={!prov}
                    onPay={async (kind) => {
                      const r = await agentPayment({ provider: prov!, stored: selected!, kind });
                      void reload();
                      return r;
                    }} />
                )}
                {tab === "Controls" && (
                  <OwnerControls vault={selected} state={state} disabled={!ownerReady} onDone={() => void reload()}
                    onPropose={() => proposeRevoke(prov!, connected!.wallet, selected!.deployment)}
                    onApply={() => applyRevoke(prov!, connected!.wallet, selected!.deployment)}
                    onClose={() => closeVault(prov!, connected!.wallet, selected!.deployment)} />
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="foot on-dark">
        <div className="container foot-grid">
          <div className="foot-brand"><Logo size={20} /><span>Built on Cardano · contracts-library</span></div>
          <nav className="foot-links" aria-label="Footer">
            <a href={REPO_URL} target="_blank" rel="noreferrer">GitHub</a>
            <a href={SPEC_URL} target="_blank" rel="noreferrer">Spec</a>
            <a href={`https://preprod.cardanoscan.io/address/${demoVaultAddress}`} target="_blank" rel="noreferrer">Cardanoscan vault</a>
          </nav>
          <p className="foot-note">Preprod test network. No real funds.</p>
        </div>
      </footer>
    </>
  );
}
