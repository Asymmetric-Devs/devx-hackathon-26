import { useCallback, useEffect, useRef, useState } from "react";
import { agentChatUrl } from "../config";
import {
  ATTACK_ADDRESS, actionToCard, type Action, availability, ChatApiError, type ChatAvailability, clearToken, createSession,
  fetchHealth, getSession, healthPollMs, loadToken, saveToken, sendChat, type SessionView,
  touchesVault, trimHistory,
} from "../chat";
import { shortAddress } from "../insight";
import { fmtBalance, fmtNum, ruleText, timeUntilResetT, useI18n } from "../i18n";
import { LogoMark } from "../components/Logo";

type Turn = { role: "user" | "assistant"; content: string; actions?: Action[] };

function useAvailability(url: string): ChatAvailability {
  const [health, setHealth] = useState<{ llm: boolean } | "unreachable" | null>(null);
  const state = availability(url, health);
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
  return state;
}

function VaultSide({ view, mode, starting, queue, hasToken, error, onStart, onStartOver }: {
  view: SessionView | null; mode: ChatAvailability; starting: boolean; queue: number | null; hasToken: boolean;
  error: string | null; onStart: () => void; onStartOver: () => void;
}) {
  const { t, locale } = useI18n();
  if (view) {
    const pct = view.budgetAda > 0 ? Math.min(100, (view.usedAda / view.budgetAda) * 100) : 0;
    return (
      <aside className="side-card" aria-label={t("vaultTitle")}>
        <div className="side-top">
          <h2 className="side-title">{t("vaultTitle")}</h2>
          <span className="pill ok"><span className="dot" />{t("active")}</span>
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
        <dl className="side-rows">
          <div><dt>{t("rowAllowed")}</dt><dd className="mono" title={view.supplier}>{shortAddress(view.supplier)}</dd></div>
          {Number.isFinite(Date.parse(view.periodEndsAt)) && <div><dt>{t("rowResets")}</dt><dd className="mono">{timeUntilResetT(t, Date.parse(view.periodEndsAt), Date.now())}</dd></div>}
        </dl>
        <div className="side-foot">
          {view.explorerUrl && <a href={view.explorerUrl} target="_blank" rel="noreferrer">{t("viewScan")}</a>}
          <button className="link" onClick={onStartOver}>{t("startOver")}</button>
        </div>
      </aside>
    );
  }
  if (hasToken) {
    return (
      <aside className="side-card" aria-busy="true" aria-label={t("vaultTitle")}>
        <h2 className="side-title">{t("preparing")}</h2>
        <p className="side-text">{queue ? t("queuePos", { n: queue }) : t("creatingOnPreprod")}</p>
        <div className="track indeterminate" aria-hidden="true"><div className="fill" /></div>
        <div className="side-foot"><button className="link" onClick={onStartOver}>{t("startOver")}</button></div>
      </aside>
    );
  }
  const offline = mode !== "online";
  return (
    <aside className="side-card" aria-label={t("getTitle")}>
      <h2 className="side-title">{t("getTitle")}</h2>
      <p className="side-text">{t("getText")}</p>
      <ul className="side-list">
        <li>{t("getLi1")}</li>
        <li>{t("getLi2")}</li>
        <li>{t("getLi3")}</li>
      </ul>
      <button className="primary wide" onClick={onStart} disabled={starting || offline}>{starting ? t("creating") : t("getBtn")}</button>
      {offline && <p className="note">{t("availableSoon")}</p>}
      {error && <p className="notice error">{error}</p>}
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
                <span className="cc-icon" aria-hidden="true">{ok ? "\u2713" : "\u00D7"}</span>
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

export function AgentChat() {
  const { t } = useI18n();
  const url = agentChatUrl;
  const mode = useAvailability(url);
  const [token, setToken] = useState<string | null>(loadToken);
  const [view, setView] = useState<SessionView | null>(null);
  const [queue, setQueue] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const startOver = useCallback(() => {
    clearToken(); setToken(null); setView(null); setQueue(null); setTurns([]); setError(null);
  }, []);

  // Load or poll the session: ready -> view, preparing -> poll, unknown -> drop the token.
  const refreshSession = useCallback(async (t: string) => {
    try {
      const s = await getSession(url, t);
      if (s.status === "ready") { setView(s); setQueue(null); } else setQueue(s.position);
    } catch (e) {
      if (e instanceof ChatApiError && e.status === 404) startOver();
    }
  }, [url, startOver]);

  useEffect(() => {
    if (!token || mode !== "online") return;
    void refreshSession(token);
    if (view) return;
    const t = setInterval(() => void refreshSession(token), 3000);
    return () => clearInterval(t);
  }, [token, mode, view, refreshSession]);

  // Scroll the log itself, never the page.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, busy]);

  const start = async () => {
    setStarting(true); setError(null);
    try {
      const s = await createSession(url);
      saveToken(s.token); setToken(s.token);
      if (s.status === "ready") setView(s); else setQueue(s.position);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("createError"));
    } finally { setStarting(false); }
  };

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || busy || !token || !view) return;
    const next: Turn[] = [...turns, { role: "user", content }];
    setTurns(next); setInput(""); setBusy(true); setError(null);
    try {
      const res = await sendChat(url, token, trimHistory(next.map(({ role, content }) => ({ role, content }))));
      setTurns([...next, { role: "assistant", content: res.reply, actions: res.actions }]);
      if (touchesVault(res.actions)) void refreshSession(token);
    } catch (e) {
      if (e instanceof ChatApiError && e.status === 404) startOver();
      else setError(e instanceof Error ? e.message : t("chatError"));
    } finally { setBusy(false); }
  };

  const suggestions = [t("chipPay"), t("chipAttack", { addr: ATTACK_ADDRESS }), t("chipBudget")];
  const offline = mode === "offline" || !url;
  const ready = mode === "online" && !!view;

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
            <div className="chat-msg assistant">
              <p>
                {offline ? t("greetOffline") : ready ? t("greetReady") : t("greetStart")}
              </p>
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={`chat-msg ${t.role}`}>
              <p>{t.content}</p>
              {t.actions && <Cards actions={t.actions} />}
            </div>
          ))}
          {busy && (
            <div className="chat-msg assistant" aria-label={t("working")}>
              <p className="typing"><span /><span /><span /></p>
              <span className="chat-hint">{t("paymentTakes")}</span>
            </div>
          )}
        </div>
        {mode === "online" && !token && (
          <div className="chat-cta"><button className="primary wide" onClick={() => void start()} disabled={starting}>{starting ? t("creating") : t("getBtn")}</button></div>
        )}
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
      <VaultSide view={view} mode={mode} starting={starting} queue={queue} hasToken={!!token} error={error}
        onStart={() => void start()} onStartOver={startOver} />
    </div>
  );
}
