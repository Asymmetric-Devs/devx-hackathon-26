import { useState } from "react";
import type { StoredVault } from "../types";
import { ada, explorerTx } from "../logic";
import type { PaymentKind, PaymentOutcome } from "../vaultService";

export interface AgentSimulatorProps {
  vault: StoredVault | null;
  disabled?: boolean;
  onPay: (kind: PaymentKind) => Promise<PaymentOutcome>;
}

export function AgentSimulator({ vault, disabled, onPay }: AgentSimulatorProps) {
  const [busy, setBusy] = useState<PaymentKind | null>(null);
  const [log, setLog] = useState<{ kind: PaymentKind; outcome?: PaymentOutcome; error?: string }[]>([]);

  const run = async (kind: PaymentKind) => {
    setBusy(kind);
    try {
      const outcome = await onPay(kind);
      setLog((l) => [{ kind, outcome }, ...l]);
    } catch (e) {
      setLog((l) => [{ kind, error: e instanceof Error ? e.message : String(e) }, ...l]);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="card">
      <h2>Agent simulator</h2>
      {!vault ? <p>No vault selected.</p> : (
        <>
          <p>Demo agent <code>{vault.deployment.agentAddress}</code> (key kept in this browser)</p>
          <div className="row">
            <button disabled={disabled || busy !== null} onClick={() => run("valid")}>Valid payment</button>
            <button disabled={disabled || busy !== null} onClick={() => run("recipient")}>Malicious: non-allowed recipient</button>
            <button disabled={disabled || busy !== null} onClick={() => run("budget")}>Malicious: over budget</button>
          </div>
          {busy && <p>Building and evaluating scripts...</p>}
          <ul>
            {log.map((l, i) => (
              <li key={i}>
                <strong>{l.kind}</strong>{" "}
                {l.error && <span className="error">{l.error}</span>}
                {l.outcome?.ok && l.outcome.txHash && (
                  <span className={l.kind === "valid" ? "ok" : "error"}>
                    {l.kind === "valid" ? "Paid" : "NOT rejected (unexpected)"} {ada(l.outcome.lovelace)} ADA:{" "}
                    <a href={explorerTx(l.outcome.txHash)} target="_blank" rel="noreferrer">{l.outcome.txHash.slice(0, 16)}...</a>
                  </span>
                )}
                {l.outcome && !l.outcome.ok && (
                  <span className={l.kind === "valid" ? "error" : "ok"}>
                    {l.kind === "valid" ? "Failed: " : "Blocked: "}{l.outcome.reason}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
