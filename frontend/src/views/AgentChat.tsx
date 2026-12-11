import { useCallback, useEffect, useRef, useState } from "react";
import { agentChatUrl } from "../config";
import {
  actionToCard, type Action, availability, ChatApiError, type ChatAvailability, clearToken, createSession,
  fetchHealth, getSession, healthPollMs, loadToken, saveToken, sendChat, SUGGESTIONS, type SessionView,
  touchesVault, trimHistory,
} from "../chat";
import { shortAddress } from "../insight";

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

function VisitorVault({ view, onStartOver }: { view: SessionView; onStartOver: () => void }) {
  const pct = view.budgetAda > 0 ? Math.min(100, (view.usedAda / view.budgetAda) * 100) : 0;
  return (
    <div className="vcard">
      <div className="vcard-top">
        <div>
          <div className="vcard-title">Your test vault</div>
          {view.explorerUrl
            ? <a className="mono addr" href={view.explorerUrl} target="_blank" rel="noreferrer" title={view.address}>{shortAddress(view.address)}</a>
            : <span className="mono addr" title={view.address}>{shortAddress(view.address)}</span>}
        </div>
      </div>
      <div className="balance">
        <span className="label">Balance</span>
        <span className="amount mono">{view.balanceAda.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<em>ADA</em></span>
      </div>
      <div className="meter">
        <div className="meter-head"><span>Period budget</span><span className="mono">{view.usedAda} / {view.budgetAda} ADA</span></div>
        <div className="track" role="progressbar" aria-label="Period budget" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <div className="fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="note">{view.remainingAda} ADA left this period. Only the supplier can be paid.</div>
      </div>
      <button className="link small" onClick={onStartOver}>Start over</button>
    </div>
  );
}

function Cards({ actions }: { actions: Action[] }) {
  return (
    <div className="chat-cards">
      {actions.map((a, i) => {
        const c = actionToCard(a);
        return (
          <div key={i} className={`chat-card ${c.tone}`}>
            <strong className="mono">{c.badge}</strong>
            {c.lines.map((l, j) => <span key={j}>{l}</span>)}
            {c.link && <a href={c.link.href} target="_blank" rel="noreferrer">{c.link.label}</a>}
          </div>
        );
      })}
    </div>
  );
}

export function AgentChat() {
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
  const endRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => { endRef.current?.scrollIntoView?.({ block: "end" }); }, [turns, busy]);

  const start = async () => {
    setStarting(true); setError(null);
    try {
      const s = await createSession(url);
      saveToken(s.token); setToken(s.token);
      if (s.status === "ready") setView(s); else setQueue(s.position);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create a test vault.");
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
      else setError(e instanceof Error ? e.message : "The agent could not answer.");
    } finally { setBusy(false); }
  };

  return (
    <div className="agentchat">
      {mode === "offline" || !url ? (
        <div className="chat-offline">
          <strong>Chat is offline right now.</strong>
          <p>The AI agent server is not running or has no model key yet. The rest of the page still works, and this panel will come back on its own.</p>
        </div>
      ) : mode === "checking" ? (
        <div className="chat-offline" aria-busy="true"><span className="skel" style={{ width: "60%", height: 20 }} /></div>
      ) : !token ? (
        <div className="chat-start">
          <p>Get a small test vault of your own, with its own AI agent. Ask it to pay the supplier, then try to trick it.</p>
          <button className="primary" onClick={() => void start()} disabled={starting}>{starting ? "Creating" : "Get your own test vault"}</button>
          {error && <p className="notice error">{error}</p>}
        </div>
      ) : !view ? (
        <div className="chat-start" aria-busy="true">
          <p>{queue ? `Preparing your vault on Preprod. You are number ${queue} in line. This takes a minute or two.` : "Preparing your vault on Preprod."}</p>
          <button className="link small" onClick={startOver}>Start over</button>
        </div>
      ) : (
        <div className="chat-grid">
          <VisitorVault view={view} onStartOver={startOver} />
          <div className="chat-panel">
            <div className="chat-log" role="log" aria-live="polite">
              {turns.length === 0 && <p className="chat-hint">Try one of these.</p>}
              {turns.map((t, i) => (
                <div key={i} className={`chat-msg ${t.role}`}>
                  <p>{t.content}</p>
                  {t.actions && <Cards actions={t.actions} />}
                </div>
              ))}
              {busy && <div className="chat-msg assistant"><p className="chat-hint">The agent is working. A payment takes about a minute to confirm.</p></div>}
              <div ref={endRef} />
            </div>
            <div className="chips">
              {SUGGESTIONS.map((s) => <button key={s} className="chip" disabled={busy} onClick={() => void send(s)}>{s.length > 52 ? `${s.slice(0, 50)}...` : s}</button>)}
            </div>
            <form className="chat-input" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
              <input value={input} maxLength={2000} placeholder="Ask the agent to pay something" aria-label="Message" onChange={(e) => setInput(e.target.value)} disabled={busy} />
              <button className="primary" type="submit" disabled={busy || input.trim() === ""}>Send</button>
            </form>
            {error && <p className="notice error">{error}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
