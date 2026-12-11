import { useEffect, useState } from "react";
import type { VaultState } from "@agentvault/off-chain";
import type { StoredVault } from "../types";
import { useI18n } from "../i18n";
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
  const { t } = useI18n();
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
      {!vault ? <p className="empty-note">{t("ctlNoVault")}</p> : (
        <>
          <div className="panel-block">
            <h3>{t("ctlRevokeTitle")}</h3>
            <p>{t("ctlRevokeText")}</p>
            <div className="row wrap">
              <button disabled={disabled || busy || revoked || pending}
                onClick={() => run(async () => {
                  const r = await onPropose();
                  setApplyAfter(r.applyAfter);
                  return { txHash: r.txHash, text: t("ctlProposed") };
                })}>{t("ctlPropose")}</button>
              <button disabled={disabled || busy || revoked || !pending || left > 0}
                onClick={() => run(async () => ({ txHash: await onApply(), text: t("ctlRevoked") }))}>
                {t("ctlApply")}{pending && left > 0 ? ` (${formatCountdown(left)})` : ""}
              </button>
            </div>
            {revoked && <p className="muted">{t("ctlAlready")}</p>}
          </div>
          <div className="panel-block">
            <h3>{t("ctlCloseTitle")}</h3>
            <p>{t("ctlCloseText")}</p>
            <button className="danger" disabled={disabled || busy}
              onClick={() => { if (confirm(t("ctlConfirm"))) void run(async () => ({ txHash: await onClose(), text: t("ctlClosed") })); }}>
              {t("ctlClose")}
            </button>
          </div>
          {busy && <p>{t("ctlSign")}</p>}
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
