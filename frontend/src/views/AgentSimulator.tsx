import { useState } from "react";
import type { StoredVault } from "../types";
import { ada } from "../logic";
import { Ledger, type LedgerRow } from "../components/Ledger";
import { shortAddress } from "../insight";
import type { PaymentKind, PaymentOutcome } from "../vaultService";

export interface AgentSimulatorProps {
  vault: StoredVault | null;
  disabled?: boolean;
  onPay: (kind: PaymentKind) => Promise<PaymentOutcome>;
}

const LABEL: Record<PaymentKind, string> = {
  valid: "Run valid payment",
  recipient: "Try paying an attacker",
  budget: "Try exceeding budget",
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

  if (!vault) return <p className="empty-note">No vault yet. Create one first, then let the demo agent try to spend.</p>;
  const locked = disabled || busy !== null;
  const rows: LedgerRow[] = log.map((l, i) => {
    const accepted = !!(l.outcome?.ok && l.outcome.txHash);
    const amount = l.outcome ? `${ada(l.outcome.lovelace)} ADA` : undefined;
    if (l.error) return { id: String(i), kind: "blocked", time: new Date(l.at).toLocaleTimeString(), event: `${LABEL[l.kind]}: error`, detail: l.error };
    if (accepted) {
      return { id: String(i), kind: l.kind === "valid" ? "accepted" : "neutral", time: new Date(l.at).toLocaleTimeString(),
        event: l.kind === "valid" ? "Accepted" : "Not blocked (unexpected)", detail: LABEL[l.kind], amount, txHash: l.outcome!.txHash };
    }
    return { id: String(i), kind: "blocked", time: new Date(l.at).toLocaleTimeString(),
      event: l.kind === "valid" ? "Failed" : "Blocked by the vault script", detail: l.outcome?.reason, amount };
  });
  return (
    <div className="stack">
      <p className="lede">
        Demo agent <code className="mono" title={vault.deployment.agentAddress}>{shortAddress(vault.deployment.agentAddress)}</code>. Its key stays in this browser.
        Send a legitimate payment, then try to break the rules and watch the chain refuse.
      </p>
      <div className="row wrap">
        <button className="primary" disabled={locked} onClick={() => run("valid")}>{LABEL.valid}</button>
        <button disabled={locked} onClick={() => run("recipient")}>{LABEL.recipient}</button>
        <button disabled={locked} onClick={() => run("budget")}>{LABEL.budget}</button>
      </div>
      {busy && <p className="muted" aria-live="polite">Building the transaction and running the scripts...</p>}
      <Ledger rows={rows} empty="No attempts yet. Run a payment above." />
    </div>
  );
}
