import { useState } from "react";
import type { Policy, PolicyForm, StoredVault } from "../types";
import { validatePolicyForm } from "../validation";
import { policySummary, shortAddress } from "../insight";
import { explorerTx } from "../logic";
import { DEMO_SUPPLIER } from "../demo";
import type { CreateStep } from "../vaultService";

export interface CreateVaultProps {
  onCreate?: (policy: Policy, onStep: (step: CreateStep, phase: "signing" | "done", txHash?: string) => void) => Promise<StoredVault>;
  disabled?: boolean;
}

const STEPS: { id: CreateStep; label: string }[] = [
  { id: "settings", label: "Set up the vault rules" },
  { id: "mint", label: "Create the vault and give the agent gas money" },
  { id: "fund", label: "Deposit your funds" },
];

export function CreateVault({ onCreate, disabled }: CreateVaultProps) {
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
    if (!onCreate) return setStatus("Vault creation is not wired yet.");
    setBusy(true); setSteps({}); setCreated(null); setStatus(null);
    try {
      const d = await onCreate(r.policy, (step, phase, txHash) => setSteps((p) => ({ ...p, [step]: { phase, txHash } })));
      setCreated(d);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack form" noValidate>
      <div className="field">
        <label htmlFor="budget">Spending budget (ADA)</label>
        <div className="row">
          <input id="budget" className="mono" inputMode="decimal" value={form.budgetAda} onChange={(e) => set("budgetAda", e.target.value)} />
          <select aria-label="Period" value={form.period} onChange={(e) => set("period", e.target.value as PolicyForm["period"])}>
            <option value="day">per day</option><option value="week">per week</option>
          </select>
        </div>
        <span className="help">The most your agent can spend in one period, in total. The chain refuses anything above it.</span>
        {errors.budgetAda && <span className="field-error">{errors.budgetAda}</span>}
      </div>
      <div className="field">
        <label htmlFor="fee">Network fee cap (ADA)</label>
        <input id="fee" className="mono" inputMode="decimal" value={form.maxNetworkFeeAda} onChange={(e) => set("maxNetworkFeeAda", e.target.value)} />
        <span className="help">The highest Cardano transaction fee the agent may pay on a single payment.</span>
        {errors.maxNetworkFeeAda && <span className="field-error">{errors.maxNetworkFeeAda}</span>}
      </div>
      <div className="field">
        <label htmlFor="deposit">Initial deposit (ADA)</label>
        <input id="deposit" className="mono" inputMode="decimal" value={form.initialDepositAda} onChange={(e) => set("initialDepositAda", e.target.value)} />
        <span className="help">Funds moved from your wallet into the vault. You can close the vault and take them back at any time.</span>
        {errors.initialDepositAda && <span className="field-error">{errors.initialDepositAda}</span>}
      </div>
      <div className="field">
        <label htmlFor="recipient">Approved recipients</label>
        <div className="row">
          <input id="recipient" className="mono" value={recipient} placeholder="addr_test1..." onChange={(e) => setRecipient(e.target.value)} />
          <button type="button" onClick={() => { if (recipient.trim()) { set("recipients", [...form.recipients, recipient.trim()]); setRecipient(""); } }}>Add</button>
        </div>
        <span className="help">The only addresses the agent can ever pay. <button type="button" className="link"
          onClick={() => !form.recipients.includes(DEMO_SUPPLIER) && set("recipients", [...form.recipients, DEMO_SUPPLIER])}>Use demo supplier</button></span>
        {errors.recipients && <span className="field-error">{errors.recipients}</span>}
        {form.recipients.length > 0 && (
          <ul className="addr-list">
            {form.recipients.map((r, i) => (
              <li key={r + i}><span className="mono" title={r}>{shortAddress(r)}{r === DEMO_SUPPLIER ? " (demo supplier)" : ""}</span>
                <button type="button" className="link" aria-label="Remove recipient" onClick={() => set("recipients", form.recipients.filter((_, j) => j !== i))}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="summary" aria-live="polite"><span className="label">Summary</span>{policySummary(form)}</div>
      <button type="submit" className="primary" disabled={disabled || busy}>{busy ? "Creating..." : "Create vault"}</button>
      {Object.keys(steps).length > 0 && (
        <ol className="steps">
          {STEPS.map((st) => {
            const s = steps[st.id];
            return (
              <li key={st.id} className={s?.phase ?? "todo"}>
                <span className="step-mark" aria-hidden="true" />
                <span className="step-label">{st.label}</span>
                {s?.phase === "signing" && <em className="muted">sign in your wallet, then wait for confirmation</em>}
                {s?.phase === "done" && s.txHash && <a className="mono" href={explorerTx(s.txHash)} target="_blank" rel="noreferrer">{s.txHash.slice(0, 16)}…</a>}
              </li>
            );
          })}
        </ol>
      )}
      {status && <p className="notice error">{status}</p>}
      {created && (
        <div className="notice ok">
          <strong>Vault created.</strong>
          <div className="small">Address <code className="mono">{created.vaultAddress}</code></div>
          <div className="small">Agent <code className="mono">{created.deployment.agentAddress}</code></div>
        </div>
      )}
    </form>
  );
}
