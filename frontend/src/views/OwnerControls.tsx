import { useEffect, useState } from "react";
import type { VaultState } from "@agentvault/off-chain";
import type { StoredVault } from "../types";
import { explorerTx, formatCountdown, secondsUntil } from "../logic";

export interface OwnerControlsProps {
  vault: StoredVault | null;
  state: VaultState | null;
  disabled?: boolean;
  onPropose: () => Promise<{ txHash: string; applyAfter: number }>;
  onApply: () => Promise<string>;
  onClose: () => Promise<string>;
  onDone: () => void;
}

export function OwnerControls({ vault, state, disabled, onPropose, onApply, onClose, onDone }: OwnerControlsProps) {
  const [applyAfter, setApplyAfter] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error: boolean; text: string; txHash?: string } | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const run = async (fn: () => Promise<{ txHash: string; text: string }>) => {
    setBusy(true); setMsg(null);
    try {
      const r = await fn();
      setMsg({ error: false, text: r.text, txHash: r.txHash });
      onDone();
    } catch (e) {
      setMsg({ error: true, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const left = applyAfter === null ? 0 : secondsUntil(applyAfter, now);
  const pending = !!state?.pending;
  const revoked = state ? !state.agentActive : false;

  return (
    <section className="stack">
      {!vault ? <p className="empty-note">No vault yet. Create one first.</p> : (
        <>
          <div className="panel-block">
            <h3>Revoke agent</h3>
            <p>Two transactions: propose, then apply once the delay has passed.</p>
            <div className="row wrap">
              <button disabled={disabled || busy || revoked || pending}
                onClick={() => run(async () => {
                  const r = await onPropose();
                  setApplyAfter(r.applyAfter);
                  return { txHash: r.txHash, text: "Revocation proposed." };
                })}>1. Propose revocation</button>
              <button disabled={disabled || busy || revoked || !pending || left > 0}
                onClick={() => run(async () => ({ txHash: await onApply(), text: "Agent revoked." }))}>
                2. Apply revocation{pending && left > 0 ? ` (${formatCountdown(left)})` : ""}
              </button>
            </div>
            {revoked && <p className="muted">The agent has been revoked.</p>}
          </div>
          <div className="panel-block">
            <h3>Close vault</h3>
            <p>Kill switch: burns the vault NFT and returns all funds to the owner.</p>
            <button className="danger" disabled={disabled || busy}
              onClick={() => { if (confirm("Close the vault and withdraw everything?")) void run(async () => ({ txHash: await onClose(), text: "Vault closed." })); }}>
              Close vault
            </button>
          </div>
          {busy && <p>Sign in your wallet, then waiting for confirmation...</p>}
          {msg && (
            <p className={msg.error ? "notice error" : "notice ok"}>
              {msg.text}{" "}
              {msg.txHash && <a className="mono" href={explorerTx(msg.txHash)} target="_blank" rel="noreferrer">{msg.txHash.slice(0, 16)}…</a>}
            </p>
          )}
        </>
      )}
    </section>
  );
}
