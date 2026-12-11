import { useState } from "react";
import type { StoredVault } from "../types";
import { ada, explorerTx } from "../logic";
import { shortAddress } from "../insight";
import type { PaymentKind, PaymentOutcome } from "../vaultService";

export interface AgentSimulatorProps {
  vault: StoredVault | null;
  disabled?: boolean;
  onPay: (kind: PaymentKind) => Promise<PaymentOutcome>;
}

const LABEL: Record<PaymentKind, string> = {
  valid: "Pay the approved supplier",
  recipient: "Try an unknown address",
  budget: "Try to overspend",
};

interface Attempt { kind: PaymentKind; at: number; outcome?: PaymentOutcome; error?: string }

export function AgentSimulator({ vault, disabled, onPay }: AgentSimulatorProps) {
  const [busy, setBusy] = useState<PaymentKind | null>(null);
  const [log, setLog] = useState<Attempt[]>([]);

  const run = async (kind: PaymentKind) => {
    setBusy(kind);
    try {
      const outcome = await onPay(kind);
      setLog((l) => [{ kind, at: Date.now(), outcome }, ...l]);
    } catch (e) {
      setLog((l) => [{ kind, at: Date.now(), error: e instanceof Error ? e.message : String(e) }, ...l]);
    } finally {
      setBusy(null);
    }
  };

  if (!vault) return <p className="muted">No vault yet. Create one first, then let the demo agent try to spend.</p>;
  const locked = disabled || busy !== null;
  return (
    <div className="stack">
      <p className="muted">
        Demo agent <code title={vault.deployment.agentAddress}>{shortAddress(vault.deployment.agentAddress)}</code>. Its key stays in this browser.
        Send a legitimate payment, then try to break the rules and watch the chain refuse.
      </p>
      <div className="row wrap">
        <button className="primary" disabled={locked} onClick={() => run("valid")}>{LABEL.valid}</button>
        <button disabled={locked} onClick={() => run("recipient")}>{LABEL.recipient}</button>
        <button disabled={locked} onClick={() => run("budget")}>{LABEL.budget}</button>
      </div>
      {busy && <p className="muted">Building the transaction and running the scripts...</p>}
      {log.length > 0 && (
        <ul className="feed">
          {log.map((l, i) => {
            const accepted = l.outcome?.ok && l.outcome.txHash;
            const blocked = l.outcome && !l.outcome.ok;
            return (
              <li key={i}>
                <span className={`dot ${accepted && l.kind === "valid" ? "ok" : "bad"}`} />
                <div className="feed-main">
                  <div>
                    {LABEL[l.kind]}{l.outcome ? `, ${ada(l.outcome.lovelace)} ADA` : ""}
                  </div>
                  <div className="muted small">
                    {new Date(l.at).toLocaleTimeString()}
                    {blocked && ` | ${l.outcome!.reason}`}
                    {l.error && ` | ${l.error}`}
                  </div>
                </div>
                {accepted && (
                  <span className="chip ok">
                    {l.kind === "valid" ? "Accepted" : "Not blocked (unexpected)"}
                    {" "}<a href={explorerTx(l.outcome!.txHash!)} target="_blank" rel="noreferrer">tx</a>
                  </span>
                )}
                {blocked && <span className={l.kind === "valid" ? "chip warn" : "chip bad"}>{l.kind === "valid" ? "Failed" : "Blocked by the chain"}</span>}
                {l.error && <span className="chip warn">Error</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
