import type { VaultDeployment, VaultState } from "@agentvault/off-chain";
import { ada, adaShort, barMath } from "../logic";
import { ruleRows, shortAddress, timeUntilReset } from "../insight";
import type { ActivityItem } from "../vaultService";
import type { LedgerRow } from "../components/Ledger";

export interface VaultOverviewProps {
  deployment: VaultDeployment;
  vaultAddress?: string;
  state: VaultState | null;
  error: string | null;
  loading: boolean;
  now: number;
  onRefresh: () => void;
  title?: string;
}

function Meter({ label, used, total, note }: { label: string; used: bigint; total: bigint; note: string }) {
  const b = barMath(used, total);
  return (
    <div className="meter">
      <div className="meter-head"><span>{label}</span><span className="mono">{adaShort(b.used)} / {adaShort(total)} ADA</span></div>
      <div className="track" role="progressbar" aria-label={label} aria-valuenow={Math.round(b.pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={b.over ? "fill over" : "fill"} style={{ width: `${b.pct}%` }} />
      </div>
      <div className="note">{note}</div>
    </div>
  );
}

/** The vault as a data panel. Takes its colors from the surrounding `.on-dark` or light context. */
export function VaultOverview({ deployment: d, vaultAddress, state, error, loading, now, onRefresh, title = "Vault" }: VaultOverviewProps) {
  return (
    <div className="vcard">
      <div className="vcard-top">
        <div>
          <div className="vcard-title">{title}</div>
          {vaultAddress && <a className="mono addr" href={`https://preprod.cardanoscan.io/address/${vaultAddress}`} target="_blank" rel="noreferrer" title={vaultAddress}>{shortAddress(vaultAddress)}</a>}
        </div>
        <button className="ghost small" onClick={onRefresh} disabled={loading}>{loading ? "Refreshing" : "Refresh"}</button>
      </div>
      {error && <p className="notice error">{error}</p>}
      {!state && !error && (
        <div aria-busy="true" className="vskel">
          <span className="skel" style={{ width: "55%", height: 40 }} />
          <span className="skel" style={{ width: "100%", height: 34 }} />
          <span className="skel" style={{ width: "100%", height: 34 }} />
        </div>
      )}
      {state && (
        <>
          <div className="balance">
            <span className="label">Balance</span>
            <span className="amount mono">{Number(ada(state.balance)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<em>ADA</em></span>
          </div>
          <Meter label="Spent this period" used={state.periodSpent} total={BigInt(d.policy.budgetLovelace)}
            note={`${adaShort(state.periodRemaining)} ADA left, resets in ${timeUntilReset(state.periodEnd, now)}`} />
          <Meter label="Protocol fee accrued" used={state.accrued} total={BigInt(d.policy.maxAccrued)}
            note={`Settled to the treasury once it passes ${adaShort(d.policy.maxAccrued)} ADA`} />
        </>
      )}
      <dl className="rules">
        {ruleRows(d.policy).map((r) => <div key={r.label}><dt>{r.label}</dt><dd className="mono">{r.value}</dd></div>)}
        <div>
          <dt>Agent</dt>
          <dd><span className={`status-dot ${state ? (state.agentActive ? "ok" : "bad") : ""}`} />{state ? (state.agentActive ? "Active" : "Revoked") : "Checking"}
            {state?.pending && <span className="warn-text"> · revocation pending</span>}</dd>
        </div>
      </dl>
    </div>
  );
}

export function when(time?: number): string {
  if (!time) return "";
  return new Date(time * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Map chain activity to ledger rows. */
export function activityRows(activity: ActivityItem[] | null): LedgerRow[] | null {
  if (activity === null) return null;
  return activity.map((a) => {
    const s = a.summary;
    const isPay = s?.kind === "payment" && s.lovelace > 0n;
    return {
      id: a.txHash,
      kind: s?.kind === "failed" ? "blocked" : s?.kind === "payment" ? "accepted" : "neutral",
      time: when(a.time),
      event: s?.title ?? "Transaction",
      detail: isPay && s.feeLovelace > 0n ? `protocol fee ${ada(s.feeLovelace)} ADA` : undefined,
      amount: isPay ? `${ada(s.lovelace)} ADA` : s?.kind === "payment" ? `${ada(s.feeLovelace)} ADA` : undefined,
      txHash: a.txHash,
    } satisfies LedgerRow;
  });
}

