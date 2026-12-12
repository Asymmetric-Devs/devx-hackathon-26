import { useRef, useState } from "react";
import { explorerTx } from "../logic";
import { useI18n } from "../i18n";
import { truncateMiddle } from "../menu";
import { timelineMeta } from "../timeline";
import { gsap, ScrollTrigger } from "../motion/gsap";
import { useGsap } from "../motion/hooks";
import { newRowIds } from "../motion/logic";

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
      <a className="mono" href={explorerTx(hash)} target="_blank" rel="noreferrer" title={hash}>{truncateMiddle(hash, 8, 6)}</a>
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
export function Ledger({ rows, empty, loading, animate }: { rows: LedgerRow[] | null; empty: string; loading?: boolean; animate?: boolean }) {
  const { t } = useI18n();
  const list = useRef<HTMLOListElement>(null);
  const seen = useRef<Set<string> | null>(null);
  const ids = rows ? rows.map((r) => r.id) : [];
  const idsKey = ids.join("|");

  // Entries stagger in as they scroll into view; entries that arrive on a refresh slide in from the top.
  useGsap(list, ({ reduce }) => {
    const ol = list.current;
    if (!ol) return;
    const fresh = newRowIds(seen.current, ids);
    const first = seen.current === null;
    seen.current = new Set(ids);
    if (!animate || reduce) return;
    const items = gsap.utils.toArray<HTMLElement>(".tl-item", ol);
    if (first) {
      gsap.set(items, { opacity: 0, y: 22 });
      gsap.set(gsap.utils.toArray(".tl-dot", ol), { scale: 0 });
      ScrollTrigger.batch(items, {
        start: "top 92%", once: true,
        onEnter: (batch) => {
          gsap.to(batch, { opacity: 1, y: 0, duration: 0.7, stagger: 0.1, ease: "power3.out" });
          gsap.to(batch.map((b) => b.querySelector(".tl-dot")), { scale: 1, duration: 0.5, stagger: 0.1, ease: "back.out(3)", delay: 0.1 });
        },
      });
    } else {
      const added = items.filter((el) => fresh.includes(el.dataset.id ?? ""));
      gsap.from(added, { opacity: 0, y: -28, duration: 0.8, ease: "expo.out", stagger: 0.08 });
      gsap.from(added.map((el) => el.querySelector(".tl-dot")), { scale: 0, duration: 0.6, ease: "back.out(3)", delay: 0.2 });
    }
  }, [idsKey, animate]);

  if (rows === null) {
    return (
      <div className="timeline" aria-busy={loading !== false}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="tl-item"><span className="skel" style={{ width: `${60 + i * 8}%`, height: 14 }} /></div>)}
      </div>
    );
  }
  if (rows.length === 0) return <div className="timeline empty">{empty}</div>;
  return (
    <ol className="timeline" ref={list}>
      {rows.map((r) => (
        <li key={r.id} data-id={r.id} className={`tl-item ${r.kind}`}>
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
