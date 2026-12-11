import type { VaultState } from "@agentvault/off-chain";
import type { StoredVault } from "../types";
import { ada, barMath, explorerTx } from "../logic";
import type { HistoryItem } from "../vaultService";

export interface DashboardProps {
  vault: StoredVault | null;
  state: VaultState | null;
  history: HistoryItem[];
  error: string | null;
  loading: boolean;
  onRefresh: () => void;
}

function Bar({ label, used, total }: { label: string; used: bigint; total: bigint }) {
  const b = barMath(used, total);
  return (
    <div>
      <div>{label}: {ada(b.used)} of {ada(total)} ADA ({ada(b.remaining)} remaining)</div>
      <div className="bar"><div className={b.over ? "fill over" : "fill"} style={{ width: `${b.pct}%` }} /></div>
    </div>
  );
}

export function Dashboard({ vault, state, history, error, loading, onRefresh }: DashboardProps) {
  return (
    <section className="card">
      <h2>Dashboard</h2>
      {!vault ? <p>No vault selected.</p> : (
        <>
          <p>Vault <code>{vault.vaultAddress}</code> <button onClick={onRefresh} disabled={loading}>Refresh</button></p>
          {error && <p className="error">{error}</p>}
          {!state && !error && <p>Loading vault state...</p>}
          {state && (
            <>
              <p>Balance: <strong>{ada(state.balance)} ADA</strong></p>
              <Bar label="Budget used this period" used={state.periodSpent} total={BigInt(vault.deployment.policy.budgetLovelace)} />
              <Bar label="Accrued protocol fee" used={state.accrued} total={BigInt(vault.deployment.policy.maxAccrued)} />
              <p>
                Agent: <code>{vault.deployment.agentAddress}</code>{" "}
                {state.agentActive ? <span className="ok">active</span> : <span className="error">revoked</span>}
                {state.pending && <span> (revocation pending)</span>}
              </p>
              <p>Period ends {new Date(state.periodEnd).toLocaleString()}</p>
            </>
          )}
          <h3>History</h3>
          {history.length === 0 ? <p>No transactions listed.</p> : (
            <ul>
              {history.map((h) => (
                <li key={h.txHash}>
                  <a href={explorerTx(h.txHash)} target="_blank" rel="noreferrer">{h.txHash.slice(0, 16)}...</a>{" "}
                  {h.time ? new Date(h.time * 1000).toLocaleString() : ""}
                  {h.valid === false && <span className="error"> script failed</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
