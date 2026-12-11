import type { VaultDeployment, VaultState } from "@agentvault/off-chain";
import { addrCount, fmtAda, fmtAdaShort, periodText, useI18n } from "../i18n";

/** How a payment is checked, drawn as an actual flow. Live values fill in when available. */
export function Flow({ deployment: d, state }: { deployment: VaultDeployment; state: VaultState | null }) {
  const { t, locale } = useI18n();
  const n = d.policy.allowedRecipients.length;
  const checks = [
    { name: t("chkBudget"), rule: t("chkBudgetRule", { a: fmtAda(d.policy.budgetLovelace, locale), p: periodText(t, d.policy.intervalMs) }), live: state ? t("chkSpent", { n: fmtAdaShort(state.periodSpent, locale) }) : null },
    { name: t("chkRecip"), rule: addrCount(t, n), live: null },
    { name: t("chkFee"), rule: t("chkFeeRule", { a: fmtAda(d.policy.maxNetworkFee, locale) }), live: null },
    { name: t("chkProto"), rule: t("chkProtoRule", { n: d.policy.feeBps / 100 }), live: state ? t("chkAccrued", { n: fmtAdaShort(state.accrued, locale) }) : null },
  ];
  return (
    <div className="flow" role="img" aria-label={t("flowAria")}>
      <div className="flow-node">
        <span className="flow-k">1</span>
        <strong>{t("flowAgent")}</strong>
        <span className="flow-s">{t("flowAgentS")}</span>
      </div>
      <div className="flow-link" aria-hidden="true" />
      <div className="flow-node">
        <span className="flow-k">2</span>
        <strong>{t("flowScript")}</strong>
        <span className="flow-s">{t("flowScriptS")}</span>
      </div>
      <div className="flow-link" aria-hidden="true" />
      <ul className="flow-checks">
        {checks.map((c) => (
          <li key={c.name}>
            <span className="tick" aria-hidden="true" />
            <span className="cname">{c.name}</span>
            <span className="crule mono">{c.rule}</span>
            {c.live && <span className="clive mono">{c.live}</span>}
          </li>
        ))}
      </ul>
      <div className="flow-link" aria-hidden="true" />
      <div className="flow-end">
        <div className="end ok"><span className="mark" />{t("flowOk")}<small>{t("flowOkS")}</small></div>
        <div className="end bad"><span className="mark" />{t("flowBad")}<small>{t("flowBadS")}</small></div>
      </div>
    </div>
  );
}
