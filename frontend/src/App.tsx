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
import { routeHref, useRoute, type Route } from "./route";
import { visiblePoll } from "./poll";
import { Logo } from "./components/Logo";
import { demoDeployment } from "./demo";
import { shortAddress } from "./insight";
import { fmtAda, periodText, recipCount, useI18n, type Key } from "./i18n";
import { CreateVault } from "./views/CreateVault";
import { Dashboard } from "./views/Dashboard";
import { AgentSimulator } from "./views/AgentSimulator";
import { OwnerControls } from "./views/OwnerControls";
import {
  agentPayment, applyRevoke, closeVault, createVaultFlow, proposeRevoke,
  vaultActivity, type ActivityItem, type Provider,
} from "./vaultService";

// Blockfrost budget: a refresh is about 5 provider requests, so one visible tab
// costs ~300 requests/hour at 60 s (it was ~2,000+ at 20 s). Hidden tabs do not poll.
const POLL_MS = 60_000;

const TABS = [
  { id: "create", label: "tabCreate" },
  { id: "vault", label: "tabVault" },
  { id: "sim", label: "tabSim" },
  { id: "controls", label: "tabControls" },
] as const satisfies readonly { id: string; label: Key }[];
type Tab = (typeof TABS)[number]["id"];
const SPEC_URL = "https://github.com/Asymmetric-Devs/devx-hackathon-26/blob/main/spec/agentvault.md";
const DEV_SNIPPET = `import { buildAgentPay }
  from "@agentvault/off-chain";

const { built } = await buildAgentPay(
  input,       // provider + agent wallet
  deployment,
  recipient,   // on the allow list
  2_000_000n,  // within the budget
);
await built.sign();
await built.submit();`;

function Arrow() {
  return <span className="arrow" aria-hidden="true">{"\u2197"}</span>;
}

const REPO_URL = "https://github.com/Asymmetric-Devs/devx-hackathon-26";

export function App() {
  const { t, lang, setLang, locale } = useI18n();
  const route = useRoute();
  const provider = useMemo(() => buildProvider(), []);
  const { connected, error, connect, disconnect } = useWallet();
  const [tab, setTab] = useState<Tab>("create");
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
    // Only the console shows this vault, so only the console reads or polls it.
    if (route === "console") void reload();
    const stop = route === "console" ? visiblePoll(() => void reload(), POLL_MS) : () => undefined;
    const c = setInterval(() => setNow(Date.now()), 30_000);
    return () => { stop(); clearInterval(c); };
  }, [reload, route]);

  const demo = useDemoVault(route === "welcome" ? prov : null);

  const ownerReady = !!connected && connected.networkOk && !!prov;
  const wallets = installedWallets();
  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([exportDeployments()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "agentvault-deployments.json"; a.click();
    URL.revokeObjectURL(url);
  };

  const p = demoDeployment.policy;
  const rulesLine = [
    t("perShort", { a: fmtAda(p.budgetLovelace, locale), p: periodText(t, p.intervalMs) }),
    recipCount(t, p.allowedRecipients.length),
    t("feeCapShort", { a: fmtAda(p.maxNetworkFee, locale) }),
    t("protoShort", { n: p.feeBps / 100 }),
  ].join(" · ");
  const goConsole = () => { location.hash = routeHref.console; };
  const tabLabel = TABS.find((x) => x.id === tab)!.label;

  return (
    <>
      <header className="topbar">
        <div className="container bar">
          <a className="brand pill-dark" href={routeHref.welcome} aria-label={t("homeLabel")}><Logo /></a>
          <nav className="links" aria-label={t("navLabel")}>
            {([["welcome", "navHome"], ["agent", "navAgent"], ["console", "navConsole"]] as [Route, Key][]).map(([r, k]) => (
              <a key={r} href={routeHref[r]} className={r === route ? "active" : ""} aria-current={r === route ? "page" : undefined}>{t(k)}</a>
            ))}
          </nav>
          <div className="bar-right">
            <div className="lang" role="group" aria-label={t("langLabel")}>
              {(["en", "es"] as const).map((l) => (
                <button key={l} type="button" className={l === lang ? "on" : ""} aria-pressed={l === lang} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
              ))}
            </div>
            <span className="net"><span className="dot ok" />{t("netPill")}</span>
            {connected ? (
              <button className="wallet" onClick={disconnect} title={`${connected.address}\n${t("disconnectTitle")}`}>
                <span className="mono">{connected.adaBalance} ADA</span>
                <span className="mono dim">{shortAddress(connected.address)}</span>
              </button>
            ) : wallets.length > 0 ? (
              <button className="wallet-cta" onClick={() => { if (route !== "console") goConsole(); else connect(wallets[0].id); }}>{t("connectWallet")}</button>
            ) : (
              <a className="wallet-cta" href={routeHref.console}>{t("connectWallet")}</a>
            )}
          </div>
        </div>
      </header>

      <main>
        {route === "welcome" && (
          <>
        <section className="hero welcome-hero">
          <div className="container">
            <div className="hero-copy">
              <h1>{t("heroTitle")}</h1>
              <p className="sub">{t("heroSub")}</p>
            </div>
            <div className="tiles">
              <a className="tile tile-agent" href={routeHref.agent}>
                <span className="tile-kicker">{t("tileAgentKicker")}</span>
                <h2>{t("tileAgentTitle")}</h2>
                <p>{t("tileAgentText")}</p>
                <span className="tile-go">{t("ctaTry")}<Arrow /></span>
              </a>
              <a className="tile tile-vault" href={routeHref.console}>
                <span className="tile-kicker">{t("tileVaultKicker")}</span>
                <h2>{t("tileVaultTitle")}</h2>
                <p>{t("tileVaultText")}</p>
                <span className="tile-go">{t("ctaCreate")}<Arrow /></span>
              </a>
              <div className="tile tile-dev">
                <span className="tile-kicker">{t("tileDevKicker")}</span>
                <h2>{t("tileDevTitle")}</h2>
                <p>{t("tileDevText")}</p>
                <pre className="tile-code" tabIndex={0}><code>{DEV_SNIPPET}</code></pre>
                <a className="tile-go" href={REPO_URL} target="_blank" rel="noreferrer">{t("seeRepo")}<Arrow /></a>
              </div>
            </div>
            <p className="cta-note">{t("noWalletLine")}</p>
            {config.network !== "preprod" && <p className="notice error">{t("networkWarn")}</p>}
          </div>
        </section>

        <section className="section">
          <div className="container">
            <h2 className="mark mark-accent">{t("howTitle")}</h2>
            <p className="section-sub">{t("howSub")}</p>
            <Flow deployment={demoDeployment} state={demo.state} />
            <p className="section-more"><a className="see-more" href={SPEC_URL} target="_blank" rel="noreferrer">{t("seeSpec")}<Arrow /></a></p>
          </div>
        </section>

        <section className="section tinted">
          <div className="container demo-grid">
            <div>
              <h2 className="mark mark-accent">{t("demoTitle")}</h2>
              <p className="section-sub">{t("demoSub")}</p>
              <p className="rules-line mono">{rulesLine}</p>
            </div>
            <div className="demo-card">
              {prov ? (
                <VaultOverview deployment={demoDeployment} vaultAddress={demoVaultAddress} state={demo.state}
                  error={demo.error} loading={demo.loading} now={demo.now} onRefresh={() => void demo.reload()} title={t("demoCardTitle")} />
              ) : <MissingProvider message={provider.ok ? undefined : provider.error} />}
              <p className="card-foot">{t("readFoot")}</p>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="section-row">
              <div>
                <h2 className="mark mark-ok">{t("actTitle")}</h2>
                <p className="section-sub">{t("actSub")}</p>
              </div>
              <a className="see-more" href={`https://preprod.cardanoscan.io/address/${demoVaultAddress}`} target="_blank" rel="noreferrer">{t("openScan")}<Arrow /></a>
            </div>
            {prov ? <Ledger rows={activityRows(demo.activity, t, locale)} empty={t("actEmpty")} /> : <div className="timeline empty">{t("actNoProvider")}</div>}
          </div>
        </section>

          </>
        )}
        {route === "agent" && (
          <>
        <section className="hero agent-page">
          <div className="container">
            <a className="btn-back" href={routeHref.welcome}>{t("backHome")}</a>
            <div className="hero-copy">
              <h1>{t("agentPageTitle")}</h1>
              <p className="sub">{t("agentPageSub")}</p>
            </div>
            {config.network !== "preprod" && <p className="notice error">{t("networkWarn")}</p>}
            <AgentChat prov={prov} wallets={wallets} connected={connected} connect={connect} walletError={error} onDeploymentsChanged={refresh} />
          </div>
        </section>
          </>
        )}
        {route === "console" && (
          <>
        <section className="section tinted console-section">
          <div className="container">
            <h2 className="mark mark-accent">{t("conTitle")}</h2>
            <p className="section-sub">{t("conSub")}</p>
            <p className="section-sub con-note">{t("conWalletNote")} <a href="https://docs.cardano.org/cardano-testnets/tools/faucet" target="_blank" rel="noreferrer">{t("faucetLink")}</a>.</p>
            <div className="console">
              <nav className="console-nav" aria-label={t("conNavLabel")} role="tablist">
                {TABS.map((x) => (
                  <button key={x.id} role="tab" aria-selected={x.id === tab} className={x.id === tab ? "navitem active" : "navitem"} onClick={() => setTab(x.id)}>{t(x.label)}</button>
                ))}
              </nav>
              <div className="console-body">
                {!connected && wallets.length === 0 && (
                  <div className="gate">
                    <strong>{t("gateNoWalletTitle")}</strong>
                    <p>{t("gateNoWalletBody")}</p>
                    <div className="row wrap">
                      <a className="btn" href="https://www.lace.io" target="_blank" rel="noreferrer">{t("installLace")}</a>
                      <a className="btn" href="https://eternl.io" target="_blank" rel="noreferrer">{t("installEternl")}</a>
                    </div>
                  </div>
                )}
                {!connected && wallets.length > 0 && (
                  <div className="gate">
                    <strong>{t("gateConnectTitle")}</strong>
                    <p>{t("gateConnectBody")}</p>
                    <div className="row wrap">{wallets.map((w) => <button key={w.id} className="primary" onClick={() => connect(w.id)}>{t("connectNamed", { name: w.name })}</button>)}</div>
                  </div>
                )}
                {connected && !connected.networkOk && <p className="notice error">{t("notPreprod")}</p>}
                {error && <p className="notice error">{error}</p>}

                <div className="console-head">
                  <h3>{t(tabLabel)}</h3>
                  {deployments.length > 0 && (
                    <div className="row wrap vaultbar">
                      <select aria-label={t("yourVaultSel")} className="mono" value={selected?.id} onChange={(e) => setSelectedId(e.target.value)}>
                        {deployments.map((d) => <option key={d.id} value={d.id}>{shortAddress(d.vaultAddress)}</option>)}
                      </select>
                      <button className="ghost small" onClick={exportJson}>{t("exportJson")}</button>
                      {selected && <button className="ghost small" onClick={() => { removeDeployment(selected.id); refresh(); }}>{t("forget")}</button>}
                    </div>
                  )}
                </div>
                {tab === "create" && (
                  <CreateVault disabled={!ownerReady}
                    onCreate={async (policy, onStep) => {
                      const v = await createVaultFlow({ provider: prov!, wallet: connected!.wallet, ownerAddress: connected!.address, policy, onStep });
                      refresh(); setSelectedId(v.id);
                      return v;
                    }} />
                )}
                {tab === "vault" && <Dashboard vault={selected} state={state} activity={activity} error={stateError} loading={loading} now={now} onRefresh={reload} />}
                {tab === "sim" && (
                  <AgentSimulator vault={selected} disabled={!prov}
                    onPay={async (kind) => {
                      const r = await agentPayment({ provider: prov!, stored: selected!, kind });
                      void reload();
                      return r;
                    }} />
                )}
                {tab === "controls" && (
                  <OwnerControls vault={selected} state={state} disabled={!ownerReady} onDone={() => void reload()}
                    onPropose={() => proposeRevoke(prov!, connected!.wallet, selected!.deployment)}
                    onApply={() => applyRevoke(prov!, connected!.wallet, selected!.deployment)}
                    onClose={() => closeVault(prov!, connected!.wallet, selected!.deployment)} />
                )}
              </div>
            </div>
          </div>
        </section>
          </>
        )}
      </main>

      <footer className="foot">
        <div className="container foot-grid">
          <div className="foot-brand"><Logo size={20} /><span>{t("footBuilt")}</span></div>
          <nav className="foot-links" aria-label={t("footNav")}>
            <a href={REPO_URL} target="_blank" rel="noreferrer">{t("footGithub")}</a>
            <a href={SPEC_URL} target="_blank" rel="noreferrer">{t("footSpec")}</a>
            <a href={`https://preprod.cardanoscan.io/address/${demoVaultAddress}`} target="_blank" rel="noreferrer">{t("footScan")}</a>
          </nav>
          <p className="foot-note">{t("footNote")}</p>
        </div>
      </footer>
    </>
  );
}
