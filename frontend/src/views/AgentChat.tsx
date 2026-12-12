import { useCallback, useEffect, useRef, useState } from "react";
import { deriveVault } from "@agentvault/off-chain";
import { agentChatUrl } from "../config";
import {
  ATTACK_ADDRESS, actionToCard, type Action, availability, bindVault, ChatApiError, type ChatAvailability, clearToken, createSession,
  fetchHealth, getSession, type Health, healthPollMs, highlightedRule, loadSession, optionStates, parseFundAda, type RuleRowId, rulesOf,
  saveSession, sendChat, sweepAgent, type SessionAwaiting, type SessionKind, type SessionState, type SessionView, toPolicy, touchesVault,
  trimHistory, walletNeedAda,
} from "../chat";
import { shortAddress } from "../insight";
import { fmtBalance, fmtNum, periodText, ruleText, timeUntilResetT, useI18n, type Key } from "../i18n";
import { LogoMark } from "../components/Logo";
import { explorerTx } from "../logic";
import { addDeployment, listDeployments, removeDeployment } from "../deployments";
import { closeVault, createVaultFlow, type CreateStep, type Provider } from "../vaultService";
import type { ConnectedWallet } from "../wallet";
import type { StoredVault } from "../types";

export interface AgentChatProps {
  prov: Provider | null;
  wallets: { id: string; name: string }[];
  connected: ConnectedWallet | null;
  connect: (name: string) => Promise<void>;
  walletError: string | null;
  /** Called when this view adds or removes a vault in the browser's list. */
  onDeploymentsChanged: () => void;
}

type Turn = { role: "user" | "assistant"; content: string; actions?: Action[] };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function useHealth(url: string): { mode: ChatAvailability; health: Health | "unreachable" | null } {
  const [health, setHealth] = useState<Health | "unreachable" | null>(null);
  const mode = availability(url, health);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const h = await fetchHealth(url);
      if (!alive) return;
      setHealth(h);
      timer = setTimeout(() => void tick(), healthPollMs(availability(url, h)));
    };
    void tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [url]);
  return { mode, health };
}

const STEPS: { id: CreateStep; label: Key }[] = [
  { id: "settings", label: "stepSettings" },
  { id: "mint", label: "stepMint" },
  { id: "fund", label: "stepFund" },
];

/** The two ways in, side by side. */
function Chooser({ testOn, starting, onTest, wallets, connected, walletError, waiting, onOwn, need }: {
  testOn: boolean; starting: SessionKind | null; onTest: () => void;
  wallets: AgentChatProps["wallets"]; connected: ConnectedWallet | null; walletError: string | null; waiting: boolean; onOwn: () => void; need: number;
}) {
  const { t } = useI18n();
  const low = !!connected && connected.networkOk && Number(connected.adaBalance) < need;
  return (
    <section className="chooser" aria-label={t("getTitle")}>
      <div className="chooser-head">
        <h2>{t("getTitle")}</h2>
        <p>{t("getText")}</p>
      </div>
      <div className="option-grid">
        <div className="option-card">
          <h3>{t("optTestTitle")}</h3>
          <p>{t("optTestText")}</p>
          <button className="primary wide" onClick={onTest} disabled={!testOn || starting !== null}>{starting === "pool" ? t("creating") : t("optTestTitle")}</button>
          {!testOn && <p className="note">{t("optTestOff")}</p>}
        </div>
        <div className="option-card">
          <h3>{t("optOwnTitle")}</h3>
          <p>{t("optOwnText")}</p>
          {!connected && (
            <div className="gate">
              <strong>{t("gateLaceTitle")}</strong>
              <ol className="gate-steps">
                <li>{t("gateStep1")} {wallets.length === 0 && <a href="https://www.lace.io" target="_blank" rel="noreferrer">{t("installLace")}</a>}</li>
                <li>{t("gateStep2")}</li>
                <li>{t("gateStep3")} <a href="https://docs.cardano.org/cardano-testnets/tools/faucet" target="_blank" rel="noreferrer">{t("faucetLink")}</a></li>
                <li>{t("gateStep4")}</li>
              </ol>
            </div>
          )}
          {connected && <p className="note mono">{t("walletConnected", { addr: shortAddress(connected.address), n: connected.adaBalance })}</p>}
          {connected && !connected.networkOk && <p className="notice error">{t("notPreprod")}</p>}
          {low && <p className="notice error">{t("walletLow", { have: connected!.adaBalance, need })}</p>}
          {walletError && <p className="notice error">{walletError}</p>}
          <button className="primary wide" onClick={onOwn} disabled={starting !== null || waiting || wallets.length === 0 || (!!connected && !connected.networkOk)}>
            {starting === "owner" || waiting ? t("optConnecting") : t("optOwnBtn")}
          </button>
        </div>
      </div>
    </section>
  );
}

/** Own-wallet session, vault not created yet: policy, fund amount, the 3 signatures, then the server's check. */
function CreateOwnVault({ awaiting, token, prov, connected, onBound, onDeploymentsChanged, onStartOver }: {
  awaiting: SessionAwaiting; token: string; prov: Provider | null; connected: ConnectedWallet | null;
  onBound: (v: SessionView) => void; onDeploymentsChanged: () => void; onStartOver: () => void;
}) {
  const { t, locale } = useI18n();
  const p = awaiting.policy;
  const [fund, setFund] = useState(String(p.fundAda));
  const [steps, setSteps] = useState<Partial<Record<CreateStep, { phase: "signing" | "done"; txHash?: string }>>>({});
  const [stored, setStored] = useState<StoredVault | null>(null);
  const [busy, setBusy] = useState<"create" | "verify" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fundAda = parseFundAda(fund, p);
  const ready = !!connected && connected.networkOk && !!prov;
  const need = walletNeedAda(p, fundAda ?? p.fundAda);
  const low = !!connected && connected.networkOk && Number(connected.adaBalance) < need;

  const verify = async (v: StoredVault) => {
    setBusy("verify"); setError(null);
    try {
      // The chain data source can trail the wallet's submit by a few seconds.
      for (let i = 0; ; i++) {
        try {
          onBound(await bindVault(agentChatUrl, token, v.deployment));
          return;
        } catch (e) {
          if (i < 5 && e instanceof ChatApiError && e.code === "invalid_vault" && /not found/i.test(e.message)) { await wait(4000); continue; }
          throw e;
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("chatError"));
    } finally { setBusy(null); }
  };

  const create = async () => {
    if (!ready || fundAda === null) return;
    setBusy("create"); setError(null); setSteps({});
    try {
      const v = await createVaultFlow({
        provider: prov!, wallet: connected!.wallet, ownerAddress: connected!.address,
        policy: toPolicy(p, awaiting.supplierAddress, fundAda),
        agent: { address: awaiting.agentAddress, floatLovelace: Math.round(p.agentFloatAda * 1_000_000) },
        onStep: (step, phase, txHash) => setSteps((prev) => ({ ...prev, [step]: { phase, txHash } })),
      });
      setStored(v); onDeploymentsChanged();
      await verify(v);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  const period = periodText(t, p.period === "week" ? 7 * 86_400_000 : 86_400_000);
  const working = busy !== null;
  return (
    <aside className="side-card" aria-label={t("ownVaultTitle")} aria-busy={working}>
      <h2 className="side-title">{t("ownVaultTitle")}</h2>
      <p className="side-text">{t("ownVaultText")}</p>
      <dl className="side-rows">
        <div><dt>{t("rowBudgetRule")}</dt><dd>{t("rulesBudgetVal", { n: fmtNum(p.budgetAda, locale), p: period })}</dd></div>
        <div><dt>{t("rowFeeCapRule")}</dt><dd>{t("rulesFeeVal", { n: fmtNum(p.maxNetworkFeeAda, locale) })}</dd></div>
        <div><dt>{t("rowOnlyRecipient")}</dt><dd className="mono" title={awaiting.supplierAddress}>{shortAddress(awaiting.supplierAddress)}</dd></div>
        <div><dt>{t("rowAgentKey")}</dt><dd className="mono" title={awaiting.agentAddress}>{shortAddress(awaiting.agentAddress)}</dd></div>
      </dl>
      <div className="field">
        <label htmlFor="fund">{t("fundLabel")}</label>
        <input id="fund" className="mono" inputMode="decimal" value={fund} disabled={working || !!stored} onChange={(e) => setFund(e.target.value)} />
        {fundAda === null && <span className="field-error">{t("fundBad", { min: p.budgetAda })}</span>}
        <span className="help">{t("floatNote", { n: p.agentFloatAda })}</span>
      </div>
      {!connected && <p className="notice error">{t("walletReconnect")}</p>}
      {connected && !connected.networkOk && <p className="notice error">{t("notPreprod")}</p>}
      {low && <p className="notice error">{t("walletLow", { have: connected!.adaBalance, need })}</p>}
      {stored ? (
        <button className="primary wide" onClick={() => void verify(stored)} disabled={working}>{busy === "verify" ? t("verifying") : t("retryVerify")}</button>
      ) : (
        <button className="primary wide" onClick={() => void create()} disabled={!ready || working || fundAda === null}>{busy === "create" ? t("ownVaultBusy") : t("ownVaultBtn")}</button>
      )}
      {Object.keys(steps).length > 0 && (
        <ol className="steps">
          {STEPS.map((st) => {
            const s = steps[st.id];
            return (
              <li key={st.id} className={s?.phase ?? "todo"}>
                <span className="step-mark" aria-hidden="true" />
                <span className="step-label">{t(st.label)}</span>
                {s?.phase === "signing" && <em className="muted">{t("signHint")}</em>}
                {s?.phase === "done" && s.txHash && <a className="mono" href={explorerTx(s.txHash)} target="_blank" rel="noreferrer">{s.txHash.slice(0, 16)}…</a>}
              </li>
            );
          })}
          {busy === "verify" && <li className="signing"><span className="step-mark" aria-hidden="true" /><span className="step-label">{t("verifying")}</span></li>}
        </ol>
      )}
      {error && <p className="notice error">{error}</p>}
      <div className="side-foot"><button className="link" onClick={onStartOver} disabled={working}>{t("startOver")}</button></div>
    </aside>
  );
}

/** Read-only rules of a vault, from its deployment and on-chain state. One row glows when a rejection names it. */
function RulesPanel({ view, hit }: { view: SessionView; hit: RuleRowId | null }) {
  const { t, locale } = useI18n();
  const r = rulesOf(view);
  const ends = Date.parse(r.periodEndsAt);
  const reset = Number.isFinite(ends) ? timeUntilResetT(t, ends, Date.now()) : "";
  const scan = view.explorerUrl ? `${view.explorerUrl.replace(/\/address\/.*$/, "")}/address/${r.supplier}` : undefined;
  const row = (id: RuleRowId) => (hit === id ? "rule-row hit" : "rule-row");
  return (
    <section className="rules" aria-label={t("rulesTitle")}>
      <h3 className="rules-title">{t("rulesTitle")}</h3>
      <dl className="rules-list">
        <div className={row("budget")}>
          <dt>{t("rowBudgetRule")}</dt>
          <dd>{t("rulesBudgetVal", { n: fmtNum(r.budgetAda, locale), p: periodText(t, r.intervalMs) })}
            <span className="rule-sub">{t("rulesBudgetLeft", { n: fmtNum(r.remainingAda, locale), r: reset })}</span></dd>
        </div>
        <div className={row("recipient")}>
          <dt>{t("rulesSupplier")}</dt>
          <dd><span className="mono" title={r.supplier}>{shortAddress(r.supplier)}</span>
            {scan && <a className="rule-sub" href={scan} target="_blank" rel="noreferrer">{t("viewScan")}</a>}</dd>
        </div>
        <div className={row("feeCap")}>
          <dt>{t("rulesFeeCap")}</dt>
          <dd>{t("rulesFeeVal", { n: fmtNum(r.feeCapAda, locale) })}</dd>
        </div>
        <div className={row("protocolFee")}>
          <dt>{t("rulesProto")}</dt>
          <dd>{t("rulesProtoVal", { pct: fmtNum(r.feeBps / 100, locale) })}
            <span className="rule-sub">{t("rulesAccrued", { n: fmtNum(r.accruedFeeAda, locale, 4) })}</span></dd>
        </div>
      </dl>
      <p className="rules-try">{t("rulesTry")}</p>
    </section>
  );
}

function VaultSide({ view, hit, queue, awaitingLabel, onStartOver, owner }: {
  view: SessionView | null; hit: RuleRowId | null; queue: number | null; awaitingLabel: boolean; onStartOver: () => void;
  owner: { canClose: boolean; closing: boolean; error: string | null; onClose: () => void } | null;
}) {
  const { t, locale } = useI18n();
  if (view) {
    const pct = view.budgetAda > 0 ? Math.min(100, (view.usedAda / view.budgetAda) * 100) : 0;
    const own = view.kind === "owner";
    return (
      <aside className="side-card" aria-label={t(own ? "vaultTitleOwn" : "vaultTitle")}>
        <div className="side-top">
          <h2 className="side-title">{t(own ? "vaultTitleOwn" : "vaultTitle")}</h2>
          <span className="pill ok"><span className="dot" />{own ? t("pillOwn") : t("active")}</span>
        </div>
        {view.explorerUrl
          ? <a className="mono addr" href={view.explorerUrl} target="_blank" rel="noreferrer" title={view.address}>{shortAddress(view.address)}</a>
          : <span className="mono addr" title={view.address}>{shortAddress(view.address)}</span>}
        <div className="balance">
          <span className="label">{t("balance")}</span>
          <span className="amount mono">{fmtBalance(view.balanceAda, locale)}<em>ADA</em></span>
        </div>
        <div className="meter">
          <div className="meter-head"><span>{t("periodBudget")}</span><span className="mono">{fmtNum(view.usedAda, locale)} / {fmtNum(view.budgetAda, locale)} ADA</span></div>
          <div className="track" role="progressbar" aria-label={t("periodBudget")} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="note">{t("leftThisPeriod", { n: fmtNum(view.remainingAda, locale) })}</div>
        </div>
        <RulesPanel view={view} hit={hit} />
        {owner && (
          <div className="close-own">
            <button className="danger wide" onClick={owner.onClose} disabled={!owner.canClose || owner.closing}>{owner.closing ? t("closing") : t("closeOwn")}</button>
            <p className="note">{t("closeOwnNote")}</p>
            {owner.error && <p className="notice error">{owner.error}</p>}
          </div>
        )}
        <div className="side-foot">
          {view.explorerUrl && <a href={view.explorerUrl} target="_blank" rel="noreferrer">{t("viewScan")}</a>}
          <button className="link" onClick={onStartOver}>{t("startOver")}</button>
        </div>
      </aside>
    );
  }
  return (
    <aside className="side-card" aria-busy="true" aria-label={t("vaultTitle")}>
      <h2 className="side-title">{t("preparing")}</h2>
      <p className="side-text">{queue ? t("queuePos", { n: queue }) : awaitingLabel ? t("verifying") : t("creatingOnPreprod")}</p>
      <div className="track indeterminate" aria-hidden="true"><div className="fill" /></div>
      <div className="side-foot"><button className="link" onClick={onStartOver}>{t("startOver")}</button></div>
    </aside>
  );
}

function Cards({ actions }: { actions: Action[] }) {
  const { t, locale } = useI18n();
  return (
    <div className="chat-cards">
      {actions.map((a, i) => {
        const c = actionToCard(a);
        if (a.kind === "payment") {
          const amount = `${fmtNum(a.lovelace / 1_000_000, locale, 6)} ADA`;
          const ok = a.status === "accepted";
          return (
            <div key={i} className={`chat-card ${c.tone}`}>
              <div className="cc-head">
                <span className="cc-icon" aria-hidden="true">{ok ? "✓" : "×"}</span>
                <strong>{ok ? t("paymentSent") : t("blockedByCardano")}</strong>
                <span className="mono cc-amount">{amount}</span>
              </div>
              <div className="cc-line">{t("toWho")} <span className="mono">{shortAddress(a.recipient)}</span></div>
              {a.status === "blocked" && (() => {
                const r = ruleText(t, a.rule, a.reason);
                return <><div className="cc-line cc-rule">{t("ruleWord")}: {r.rule}</div><div className="cc-line">{r.reason}</div></>;
              })()}
              {c.link && <a href={c.link.href} target="_blank" rel="noreferrer">{t("viewScan")}</a>}
            </div>
          );
        }
        return (
          <div key={i} className="chat-card info">
            <div className="cc-head"><strong>{t("vaultStatus")}</strong></div>
            <div className="cc-line">{t("budgetUsedLine", { used: fmtNum(a.usedAda, locale), budget: fmtNum(a.budgetAda, locale), left: fmtNum(a.remainingAda, locale) })}</div>
            <div className="cc-line">{t("balanceLine", { n: fmtNum(a.balanceAda, locale) })}</div>
          </div>
        );
      })}
    </div>
  );
}

export function AgentChat({ prov, wallets, connected, connect, walletError, onDeploymentsChanged }: AgentChatProps) {
  const { t } = useI18n();
  const url = agentChatUrl;
  const { mode, health } = useHealth(url);
  const options = optionStates(health);
  const [sess, setSess] = useState(loadSession);
  const [state, setState] = useState<SessionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState<SessionKind | null>(null);
  const [wantOwn, setWantOwn] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [hit, setHit] = useState<RuleRowId | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const view = state?.status === "ready" ? state : null;
  const awaiting = state?.status === "awaiting_vault" ? state : null;
  const queue = state?.status === "preparing" ? state.position : null;

  const startOver = useCallback(() => {
    if (sess?.kind === "owner") void fetch(`${url}/session/${sess.token}`, { method: "DELETE" }).catch(() => undefined);
    clearToken(); setSess(null); setState(null); setTurns([]); setError(null); setHit(null); setWantOwn(false);
  }, [sess, url]);

  // Load or poll the session: unknown -> drop the token; a test vault in the queue -> poll.
  const refreshSession = useCallback(async (s: { token: string }) => {
    try {
      setState(await getSession(url, s.token));
    } catch (e) {
      if (e instanceof ChatApiError && e.status === 404) { clearToken(); setSess(null); setState(null); }
    }
  }, [url]);

  useEffect(() => {
    if (!sess || mode !== "online") return;
    void refreshSession(sess);
    if (state?.status !== "preparing" && state !== null) return;
    const timer = setInterval(() => void refreshSession(sess), 3000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sess?.token, mode, state?.status, refreshSession]);

  // An own-wallet vault restored from the server also shows up in the console.
  useEffect(() => {
    if (!view || view.kind !== "owner" || !view.deployment || !connected) return;
    const d = view.deployment;
    const id = `${d.walletSeed.txHash}#${d.walletSeed.outputIndex}`;
    if (listDeployments().some((x) => x.id === id)) return;
    addDeployment({
      id, createdAt: new Date().toISOString(), network: "preprod", vaultAddress: view.address,
      policyId: deriveVault(d).wallet.unit.slice(0, 56), ownerAddress: connected.address, deployment: d, createTxs: [],
    });
    onDeploymentsChanged();
  }, [view?.address, connected?.address]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll the log itself, never the page.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, busy]);

  useEffect(() => {
    if (!hit) return;
    const timer = setTimeout(() => setHit(null), 6000);
    return () => clearTimeout(timer);
  }, [hit]);

  const begin = async (kind: SessionKind) => {
    setStarting(kind); setError(null); setNotice(null);
    try {
      const s = await createSession(url, kind);
      const next = { token: s.token, kind };
      saveSession(next); setSess(next);
      setState(s.status === "preparing" ? { status: "preparing", position: s.position } : s);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("createError"));
    } finally { setStarting(null); }
  };

  const laceId = () => (wallets.find((w) => /lace/i.test(w.id)) ?? wallets[0])?.id;
  const pickOwn = () => {
    if (connected) return void begin("owner");
    const id = laceId();
    if (!id) return;
    setWantOwn(true);
    void connect(id);
  };
  useEffect(() => {
    if (wantOwn && connected?.networkOk && !sess) { setWantOwn(false); void begin("owner"); }
    if (wantOwn && walletError) setWantOwn(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantOwn, connected, walletError]);

  const closeOwn = async () => {
    if (!view?.deployment || !prov || !connected || !sess) return;
    if (!confirm(t("closeConfirm"))) return;
    setClosing(true); setCloseError(null);
    try {
      const d = view.deployment;
      await closeVault(prov, connected.wallet, d);
      let floatBack = false;
      for (let i = 0; i < 4 && !floatBack; i++) {
        try {
          const r = await sweepAgent(url, sess.token, connected.address);
          floatBack = r.status === "swept" || r.status === "nothing";
        } catch (e) {
          if (!(e instanceof ChatApiError && e.code === "vault_open")) break;
          await wait(4000);
        }
      }
      removeDeployment(`${d.walletSeed.txHash}#${d.walletSeed.outputIndex}`); onDeploymentsChanged();
      clearToken(); setSess(null); setState(null); setTurns([]); setHit(null);
      setNotice(floatBack ? t("closedOwn") : t("closedKeepFloat"));
    } catch (e) {
      setCloseError(e instanceof Error ? e.message : String(e));
    } finally { setClosing(false); }
  };

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || busy || !sess || !view) return;
    const next: Turn[] = [...turns, { role: "user", content }];
    setTurns(next); setInput(""); setBusy(true); setError(null);
    try {
      const res = await sendChat(url, sess.token, trimHistory(next.map(({ role, content }) => ({ role, content }))));
      setTurns([...next, { role: "assistant", content: res.reply, actions: res.actions }]);
      setHit(highlightedRule(res.actions));
      if (touchesVault(res.actions)) void refreshSession(sess);
    } catch (e) {
      if (e instanceof ChatApiError && e.status === 404) startOver();
      else setError(e instanceof Error ? e.message : t("chatError"));
    } finally { setBusy(false); }
  };

  const suggestions = [t("chipPay"), t("chipAttack", { addr: ATTACK_ADDRESS }), t("chipBudget")];
  const offline = mode === "offline" || !url;
  const ready = mode === "online" && !!view;
  const owner = sess?.kind === "owner";
  const need = walletNeedAda({ budgetAda: 20, period: "day", fundAda: 25, maxNetworkFeeAda: 2, agentFloatAda: 6 });
  const greet = offline ? t("greetOffline") : ready ? t(owner ? "greetReadyOwn" : "greetReady") : awaiting ? t("greetAwaiting") : t("greetStart");

  if (mode === "online" && !sess) {
    return (
      <>
        {notice && <p className="notice ok">{notice}</p>}
        {error && <p className="notice error">{error}</p>}
        <Chooser testOn={options.testVault.available} starting={starting} onTest={() => void begin("pool")} wallets={wallets}
          connected={connected} walletError={walletError} waiting={wantOwn} onOwn={pickOwn} need={need} />
      </>
    );
  }

  return (
    <div className="chat-grid">
      <section className="chat-panel" aria-label={t("chatLabel")}>
        <header className="chat-head">
          <span className="avatar" aria-hidden="true"><LogoMark size={18} /></span>
          <div>
            <div className="chat-name">{t("agentName")}</div>
            <div className="chat-status">
              <span className={`dot ${offline ? "off" : mode === "online" ? "ok" : ""}`} />
              {offline ? t("statusOffline") : mode === "checking" ? t("statusConnecting") : t("statusOnline")}
            </div>
          </div>
        </header>
        <div className="chat-log" ref={logRef} role="log" aria-live="polite">
          {turns.length === 0 && (
            <div className="chat-msg assistant"><p>{greet}</p></div>
          )}
          {turns.map((turn, i) => (
            <div key={i} className={`chat-msg ${turn.role}`}>
              <p>{turn.content}</p>
              {turn.actions && <Cards actions={turn.actions} />}
            </div>
          ))}
          {busy && (
            <div className="chat-msg assistant" aria-label={t("working")}>
              <p className="typing"><span /><span /><span /></p>
              <span className="chat-hint">{t("paymentTakes")}</span>
            </div>
          )}
        </div>
        {offline ? (
          <div className="chat-offline">
            <strong>{t("offlineTitle")}</strong>
            <span>{t("offlineBody")}</span>
          </div>
        ) : (
          <>
            <div className="chips">
              {suggestions.map((s) => <button key={s} className="chip" disabled={busy || !ready} onClick={() => void send(s)}>{s.length > 40 ? `${s.slice(0, 38)}...` : s}</button>)}
            </div>
            <form className="chat-input" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
              <input value={input} maxLength={2000} aria-label="Message" disabled={busy || !ready}
                placeholder={ready ? t("placeholderReady") : t("placeholderStart")}
                onChange={(e) => setInput(e.target.value)} />
              <button className="primary" type="submit" disabled={busy || !ready || input.trim() === ""}>{t("send")}</button>
            </form>
          </>
        )}
        {error && ready && <p className="notice error">{error}</p>}
      </section>
      {awaiting && sess ? (
        <CreateOwnVault awaiting={awaiting} token={sess.token} prov={prov} connected={connected}
          onBound={(v) => setState(v)} onDeploymentsChanged={onDeploymentsChanged} onStartOver={startOver} />
      ) : (
        <VaultSide view={view} hit={hit} queue={queue} awaitingLabel={false} onStartOver={startOver}
          owner={owner && view ? { canClose: !!connected?.networkOk && !!prov, closing, error: closeError, onClose: () => void closeOwn() } : null} />
      )}
    </div>
  );
}
