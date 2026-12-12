import { useState } from "react";
import { explorerTx } from "../logic";
import { useI18n } from "../i18n";
import { timelineMeta } from "../timeline";

export interface LedgerRow {
  id: string;
  kind: "accepted" | "blocked" | "neutral";
  time: string;
  event: string;
  detail?: string;
  amount?: string;
  txHash?: string;
}

export function CopyHash({ hash }: { hash: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <span className="hash">
      <a className="mono" href={explorerTx(hash)} target="_blank" rel="noreferrer" title={hash}>{hash.slice(0, 8)}…{hash.slice(-6)}</a>
      <button type="button" className="icon-btn" aria-label={t("copyHash")} title={t("copyTitle")}
        onClick={() => { void navigator.clipboard?.writeText(hash); setDone(true); setTimeout(() => setDone(false), 1200); }}>
        {done ? t("copied") : (
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2"><rect x="4" y="4" width="7" height="7" rx="1.5" /><path d="M8 2.5V2a1 1 0 0 0-1-1H2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h.5" /></svg>
        )}
      </button>
    </span>
  );
}

/** Activity as a vertical timeline: a dot colored by outcome, a meta line, then the event. */
export function Ledger({ rows, empty, loading }: { rows: LedgerRow[] | null; empty: string; loading?: boolean }) {
  const { t } = useI18n();
  if (rows === null) {
    return (
      <div className="timeline" aria-busy={loading !== false}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="tl-item"><span className="skel" style={{ width: `${60 + i * 8}%`, height: 14 }} /></div>)}
      </div>
    );
  }
  if (rows.length === 0) return <div className="timeline empty">{empty}</div>;
  return (
    <ol className="timeline">
      {rows.map((r) => (
        <li key={r.id} className={`tl-item ${r.kind}`}>
          <span className="tl-dot" aria-hidden="true" />
          <span className="tl-meta">{timelineMeta(r.kind, r.time, t)}</span>
          <span className="tl-main">
            {r.txHash
              ? <a href={explorerTx(r.txHash)} target="_blank" rel="noreferrer">{r.event}</a>
              : <span>{r.event}</span>}
            {r.amount && <span className="mono tl-amount">{r.amount}</span>}
          </span>
          {r.detail && <span className="tl-detail">{r.detail}</span>}
          <span className="tl-tx">{r.txHash ? <CopyHash hash={r.txHash} /> : <span className="muted">{t("notSubmitted")}</span>}</span>
        </li>
      ))}
    </ol>
  );
}
