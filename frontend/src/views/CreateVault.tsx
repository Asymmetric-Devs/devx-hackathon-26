import { useState } from "react";
import type { Policy, PolicyForm, StoredVault } from "../types";
import { validatePolicyForm } from "../validation";
import { shortAddress } from "../insight";
import { localizeValidation, useI18n, type Key, type T } from "../i18n";
import { explorerTx } from "../logic";
import { DEMO_SUPPLIER } from "../demo";
import type { CreateStep } from "../vaultService";
import { errorText } from "../walletSync";

export interface CreateVaultProps {
  onCreate?: (policy: Policy, onStep: (step: CreateStep, phase: "signing" | "done", txHash?: string) => void) => Promise<StoredVault>;
  disabled?: boolean;
}

const STEPS: { id: CreateStep; label: Key }[] = [
  { id: "settings", label: "stepSettings" },
  { id: "mint", label: "stepMint" },
  { id: "fund", label: "stepFund" },
];

function summary(t: T, f: PolicyForm): string {
  const n = f.recipients.length;
  const to = n === 0 ? t("sumNoAddr") : n === 1 ? t("sumAddrOne") : t("sumAddrMany", { n });
  const p = f.period === "week" ? t("periodWeek") : t("periodDay");
  return t("sumText", { b: f.budgetAda || "0", p, to, f: f.maxNetworkFeeAda || "0", d: f.initialDepositAda || "0" });
}

export function CreateVault({ onCreate, disabled }: CreateVaultProps) {
  const { t } = useI18n();
  const [form, setForm] = useState<PolicyForm>({
    budgetAda: "50", period: "day", recipients: [], maxNetworkFeeAda: "2", initialDepositAda: "100",
  });
  const [recipient, setRecipient] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof PolicyForm, string>>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [steps, setSteps] = useState<Partial<Record<CreateStep, { phase: "signing" | "done"; txHash?: string }>>>({});
  const [created, setCreated] = useState<StoredVault | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof PolicyForm>(k: K, v: PolicyForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = validatePolicyForm(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    if (!onCreate) return setStatus(t("notWired"));
    setBusy(true); setSteps({}); setCreated(null); setStatus(null);
    try {
      const d = await onCreate(r.policy, (step, phase, txHash) => setSteps((p) => ({ ...p, [step]: { phase, txHash } })));
      setCreated(d);
    } catch (err) {
      setStatus(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack form" noValidate>
      <div className="field">
        <label htmlFor="budget">{t("fBudget")}</label>
        <div className="row">
          <input id="budget" className="mono" inputMode="decimal" value={form.budgetAda} onChange={(e) => set("budgetAda", e.target.value)} />
          <select aria-label={t("fPeriod")} value={form.period} onChange={(e) => set("period", e.target.value as PolicyForm["period"])}>
            <option value="day">{t("fPerDay")}</option><option value="week">{t("fPerWeek")}</option>
          </select>
        </div>
        <span className="help">{t("fBudgetHelp")}</span>
        {errors.budgetAda && <span className="field-error">{localizeValidation(t, errors.budgetAda)}</span>}
      </div>
      <div className="field">
        <label htmlFor="fee">{t("fFee")}</label>
        <input id="fee" className="mono" inputMode="decimal" value={form.maxNetworkFeeAda} onChange={(e) => set("maxNetworkFeeAda", e.target.value)} />
        <span className="help">{t("fFeeHelp")}</span>
        {errors.maxNetworkFeeAda && <span className="field-error">{localizeValidation(t, errors.maxNetworkFeeAda)}</span>}
      </div>
      <div className="field">
        <label htmlFor="deposit">{t("fDeposit")}</label>
        <input id="deposit" className="mono" inputMode="decimal" value={form.initialDepositAda} onChange={(e) => set("initialDepositAda", e.target.value)} />
        <span className="help">{t("fDepositHelp")}</span>
        {errors.initialDepositAda && <span className="field-error">{localizeValidation(t, errors.initialDepositAda)}</span>}
      </div>
      <div className="field">
        <label htmlFor="recipient">{t("fRecipients")}</label>
        <div className="row">
          <input id="recipient" className="mono" value={recipient} placeholder="addr_test1..." onChange={(e) => setRecipient(e.target.value)} />
          <button type="button" onClick={() => { if (recipient.trim()) { set("recipients", [...form.recipients, recipient.trim()]); setRecipient(""); } }}>{t("fAdd")}</button>
        </div>
        <span className="help">{t("fRecipHelp")} <button type="button" className="link"
          onClick={() => !form.recipients.includes(DEMO_SUPPLIER) && set("recipients", [...form.recipients, DEMO_SUPPLIER])}>{t("fUseDemo")}</button></span>
        {errors.recipients && <span className="field-error">{localizeValidation(t, errors.recipients)}</span>}
        {form.recipients.length > 0 && (
          <ul className="addr-list">
            {form.recipients.map((r, i) => (
              <li key={r + i}><span className="mono" title={r}>{shortAddress(r)}{r === DEMO_SUPPLIER ? ` (${t("fDemoSupplier")})` : ""}</span>
                <button type="button" className="link" aria-label={t("fRemoveAria")} onClick={() => set("recipients", form.recipients.filter((_, j) => j !== i))}>{t("fRemove")}</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="summary" aria-live="polite"><span className="label">{t("fSummary")}</span>{summary(t, form)}</div>
      <button type="submit" className="primary" disabled={disabled || busy}>{busy ? t("fCreating") : t("fCreate")}</button>
      {Object.keys(steps).length > 0 && (
        <ol className="steps">
          {STEPS.map((st) => {
            const s = steps[st.id];
            return (
              <li key={st.id} className={s?.phase ?? "todo"}>
                <span className="step-mark" aria-hidden="true" />
                <span className="step-label">{t(st.label)}</span>
                {s?.phase === "signing" && <em className="muted">{t("signHint")}</em>}
                {s?.phase === "done" && s.txHash && <a className="mono" href={explorerTx(s.txHash)} target="_blank" rel="noreferrer">{s.txHash.slice(0, 16)}…</a>}
              </li>
            );
          })}
        </ol>
      )}
      {status && <p className="notice error">{status}</p>}
      {created && (
        <div className="notice ok">
          <strong>{t("created")}</strong>
          <div className="small">{t("addressWord")} <code className="mono">{created.vaultAddress}</code></div>
          <div className="small">{t("agentWord")} <code className="mono">{created.deployment.agentAddress}</code></div>
        </div>
      )}
    </form>
  );
}
