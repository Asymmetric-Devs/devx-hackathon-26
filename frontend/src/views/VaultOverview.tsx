import type { VaultDeployment, VaultState } from "@agentvault/off-chain";
import { barMath } from "../logic";
import { shortAddress } from "../insight";
import { addrCount, fmtAda, fmtAdaShort, fmtBalance, labelName, periodText, timeUntilResetT, useI18n, type T } from "../i18n";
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
  const { locale } = useI18n();
  const b = barMath(used, total);
  return (
    <div className="meter">
      <div className="meter-head"><span>{label}</span><span className="mono">{fmtAdaShort(b.used, locale)} / {fmtAdaShort(total, locale)} ADA</span></div>
      <div className="track" role="progressbar" aria-label={label} aria-valuenow={Math.round(b.pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={b.over ? "fill over" : "fill"} style={{ width: `${b.pct}%` }} />
      </div>
      <div className="note">{note}</div>
    </div>
  );
}

/** The vault as a data panel. Takes its colors from the surrounding `.on-dark` or light context. */
export function VaultOverview({ deployment: d, vaultAddress, state, error, loading, now, onRefresh, title }: VaultOverviewProps) {
  const { t, locale } = useI18n();
  const rows = [
    { label: t("rowBudget"), value: t("rowBudgetVal", { a: fmtAda(d.policy.budgetLovelace, locale), p: periodText(t, d.policy.intervalMs) }) },
    { label: t("rowRecipients"), value: addrCount(t, d.policy.allowedRecipients.length) },
    { label: t("rowNetFee"), value: `${fmtAda(d.policy.maxNetworkFee, locale)} ADA` },
    { label: t("rowProto"), value: `${d.policy.feeBps / 100}%` },
  ];
  return (
    <div className="vcard">
      <div className="vcard-top">
        <div>
          <div className="vcard-title">{title ?? t("tabVault")}</div>
          {vaultAddress && <a className="mono addr" href={`https://preprod.cardanoscan.io/address/${vaultAddress}`} target="_blank" rel="noreferrer" title={vaultAddress}>{shortAddress(vaultAddress)}</a>}
        </div>
        <button className="ghost small" onClick={onRefresh} disabled={loading}>{loading ? t("refreshing") : t("refresh")}</button>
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
            <span className="label">{t("balance")}</span>
            <span className="amount mono">{fmtBalance(Number(state.balance) / 1_000_000, locale)}<em>ADA</em></span>
          </div>
          <Meter label={t("spentPeriod")} used={state.periodSpent} total={BigInt(d.policy.budgetLovelace)}
            note={t("leftResets", { n: fmtAdaShort(state.periodRemaining, locale), t: timeUntilResetT(t, state.periodEnd, now) })} />
          <Meter label={t("protoAccrued")} used={state.accrued} total={BigInt(d.policy.maxAccrued)}
            note={t("settledOver", { n: fmtAdaShort(d.policy.maxAccrued, locale) })} />
        </>
      )}
      <dl className="rules">
        {rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd className="mono">{r.value}</dd></div>)}
        <div>
          <dt>{t("agentWord")}</dt>
          <dd><span className={`status-dot ${state ? (state.agentActive ? "ok" : "bad") : ""}`} />{state ? (state.agentActive ? t("agentActive") : t("agentRevoked")) : t("agentChecking")}
            {state?.pending && <span className="warn-text"> · {t("revocationPending")}</span>}</dd>
        </div>
      </dl>
    </div>
  );
}

export function when(time: number | undefined, locale: string): string {
  if (!time) return "";
  return new Date(time * 1000).toLocaleString(locale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Map chain activity to ledger rows. */
export function activityRows(activity: ActivityItem[] | null, t: T, locale: string): LedgerRow[] | null {
  if (activity === null) return null;
  return activity.map((a) => {
    const s = a.summary;
    const isPay = s?.kind === "payment" && s.lovelace > 0n;
    return {
      id: a.txHash,
      kind: s?.kind === "failed" ? "blocked" : s?.kind === "payment" ? "accepted" : "neutral",
      time: when(a.time, locale),
      event: !s ? t("evTx") : s.kind === "failed" ? t("evRejected") : s.kind === "vault" ? t("evVault")
        : s.to ? t("evPaid", { n: fmtAda(s.lovelace, locale), who: labelName(t, s.to) }) : t("evSettled", { n: fmtAda(s.feeLovelace, locale) }),
      detail: isPay && s.feeLovelace > 0n ? t("evFee", { n: fmtAda(s.feeLovelace, locale) }) : undefined,
      amount: isPay ? `${fmtAda(s.lovelace, locale)} ADA` : s?.kind === "payment" ? `${fmtAda(s.feeLovelace, locale)} ADA` : undefined,
      txHash: a.txHash,
    } satisfies LedgerRow;
  });
}

