import { useState } from "react";
import { explorerTx } from "../logic";
import { useI18n } from "../i18n";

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

export function Ledger({ rows, empty, loading }: { rows: LedgerRow[] | null; empty: string; loading?: boolean }) {
  const { t } = useI18n();
  if (rows === null) {
    return (
      <div className="ledger" aria-busy={loading !== false}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="ledger-row"><span className="skel" style={{ width: `${60 + i * 8}%`, height: 14 }} /></div>)}
      </div>
    );
  }
  if (rows.length === 0) return <div className="ledger empty">{empty}</div>;
  return (
    <div className="ledger" role="table">
      <div className="ledger-head" role="row"><span>{t("lgTime")}</span><span>{t("lgEvent")}</span><span className="num">{t("lgAmount")}</span><span>{t("lgTx")}</span></div>
      {rows.map((r) => (
        <div key={r.id} className={`ledger-row ${r.kind}`} role="row">
          <span className="mono time">{r.time}</span>
          <span className="event">{r.event}{r.detail && <small>{r.detail}</small>}</span>
          <span className="mono num">{r.amount ?? ""}</span>
          <span className="tx">{r.txHash ? <CopyHash hash={r.txHash} /> : <span className="muted">{t("notSubmitted")}</span>}</span>
        </div>
      ))}
    </div>
  );
}
