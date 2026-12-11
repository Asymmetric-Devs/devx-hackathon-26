import { useState } from "react";
import type { StoredVault } from "../types";
import { fmtAda, localizeReason, useI18n, type Key } from "../i18n";
import { Ledger, type LedgerRow } from "../components/Ledger";
import { shortAddress } from "../insight";
import type { PaymentKind, PaymentOutcome } from "../vaultService";

export interface AgentSimulatorProps {
  vault: StoredVault | null;
  disabled?: boolean;
  onPay: (kind: PaymentKind) => Promise<PaymentOutcome>;
}

const LABEL_KEY: Record<PaymentKind, Key> = { valid: "simValid", recipient: "simRecipient", budget: "simBudget" };

interface Attempt { kind: PaymentKind; at: number; outcome?: PaymentOutcome; error?: string }

export function AgentSimulator({ vault, disabled, onPay }: AgentSimulatorProps) {
  const { t, locale } = useI18n();
  const LABEL = (k: PaymentKind) => t(LABEL_KEY[k]);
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

  if (!vault) return <p className="empty-note">{t("simNoVault")}</p>;
  const locked = disabled || busy !== null;
  const rows: LedgerRow[] = log.map((l, i) => {
    const accepted = !!(l.outcome?.ok && l.outcome.txHash);
    const amount = l.outcome ? `${fmtAda(l.outcome.lovelace, locale)} ADA` : undefined;
    if (l.error) return { id: String(i), kind: "blocked", time: new Date(l.at).toLocaleTimeString(locale), event: t("simError", { label: LABEL(l.kind) }), detail: l.error };
    if (accepted) {
      return { id: String(i), kind: l.kind === "valid" ? "accepted" : "neutral", time: new Date(l.at).toLocaleTimeString(locale),
        event: l.kind === "valid" ? t("simAccepted") : t("simUnexpected"), detail: LABEL(l.kind), amount, txHash: l.outcome!.txHash };
    }
    return { id: String(i), kind: "blocked", time: new Date(l.at).toLocaleTimeString(locale),
      event: l.kind === "valid" ? t("simFailed") : t("simBlocked"), detail: localizeReason(t, l.outcome?.reason), amount };
  });
  return (
    <div className="stack">
      <p className="lede">
        {t("simIntroA")} <code className="mono" title={vault.deployment.agentAddress}>{shortAddress(vault.deployment.agentAddress)}</code>. {t("simIntroB")}
      </p>
      <div className="row wrap">
        <button className="primary" disabled={locked} onClick={() => run("valid")}>{LABEL("valid")}</button>
        <button disabled={locked} onClick={() => run("recipient")}>{LABEL("recipient")}</button>
        <button disabled={locked} onClick={() => run("budget")}>{LABEL("budget")}</button>
      </div>
      {busy && <p className="muted" aria-live="polite">{t("simBuilding")}</p>}
      <Ledger rows={rows} empty={t("simNone")} />
    </div>
  );
}
