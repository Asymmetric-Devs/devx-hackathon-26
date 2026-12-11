import type { VaultDeployment, VaultState } from "@agentvault/off-chain";
import { ada, adaShort, barMath, explorerTx } from "../logic";
import { policyChips, shortAddress, timeUntilReset } from "../insight";
import type { ActivityItem } from "../vaultService";

export interface VaultOverviewProps {
  deployment: VaultDeployment;
  vaultAddress?: string;
  state: VaultState | null;
  activity: ActivityItem[] | null;
  error: string | null;
  loading: boolean;
  now: number;
  onRefresh: () => void;
}

function Meter({ label, used, total, note }: { label: string; used: bigint; total: bigint; note: string }) {
  const b = barMath(used, total);
  return (
    <div className="meter">
      <div className="meter-head"><span>{label}</span><strong>{adaShort(b.used)} / {adaShort(total)} ADA</strong></div>
      <div className="bar" role="progressbar" aria-valuenow={Math.round(b.pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={b.over ? "fill over" : "fill"} style={{ width: `${b.pct}%` }} />
      </div>
      <div className="muted small">{note}</div>
    </div>
  );
}

function when(time?: number): string {
  if (!time) return "";
  return new Date(time * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function VaultOverview({ deployment: d, vaultAddress, state, activity, error, loading, now, onRefresh }: VaultOverviewProps) {
  return (
    <div className="overview">
      <div className="overview-top">
        <div className="muted small">
          Vault {vaultAddress && <code title={vaultAddress}>{shortAddress(vaultAddress)}</code>}
        </div>
        <button className="ghost" onClick={onRefresh} disabled={loading}>{loading ? "Refreshing..." : "Refresh"}</button>
      </div>
      <div className="chips">{policyChips(d.policy).map((c) => <span className="chip rule" key={c}>{c}</span>)}</div>
      {error && <p className="notice error">{error}</p>}
      {!state && !error && <div className="skeleton" aria-busy="true">Loading vault state from Preprod...</div>}
      {state && (
        <div className="stats">
          <div className="stat">
            <div className="muted small">Balance</div>
            <div className="big">{Number(ada(state.balance)).toLocaleString(undefined, { maximumFractionDigits: 2 })} <span>ADA</span></div>
            <span className={`chip ${state.agentActive ? "ok" : "bad"}`}>{state.agentActive ? "Agent active" : "Agent revoked"}</span>
            {state.pending && <span className="chip warn">Revocation pending</span>}
          </div>
          <Meter label="Spent this period" used={state.periodSpent} total={BigInt(d.policy.budgetLovelace)}
            note={`${adaShort(state.periodRemaining)} ADA left, resets in ${timeUntilReset(state.periodEnd, now)}`} />
          <Meter label="Protocol fee accrued" used={state.accrued} total={BigInt(d.policy.maxAccrued)}
            note={`Settled to the treasury once it passes ${adaShort(d.policy.maxAccrued)} ADA`} />
        </div>
      )}
      <h3>Recent activity</h3>
      {activity === null ? <p className="muted">Loading activity...</p> : activity.length === 0 ? (
        <p className="muted">No transactions yet.</p>
      ) : (
        <ul className="feed">
          {activity.map((a) => (
            <li key={a.txHash}>
              <span className={`dot ${a.summary?.kind === "failed" ? "bad" : a.summary?.kind === "payment" ? "ok" : "neutral"}`} />
              <div className="feed-main">
                <div>{a.summary?.title ?? "Transaction"}</div>
                <div className="muted small">
                  {when(a.time)}
                  {a.summary && a.summary.feeLovelace > 0n && a.summary.kind === "payment" && a.summary.lovelace > 0n
                    ? ` | protocol fee ${ada(a.summary.feeLovelace)} ADA` : ""}
                </div>
              </div>
              <a href={explorerTx(a.txHash)} target="_blank" rel="noreferrer">Cardanoscan</a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
