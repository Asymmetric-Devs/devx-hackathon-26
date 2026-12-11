import { useState } from "react";
import type { Policy, PolicyForm, VaultDeployment } from "../types";
import { validatePolicyForm } from "../validation";

export interface CreateVaultProps {
  /** Ticket 04 wires this to the off-chain create-vault builder. */
  onCreate?: (policy: Policy) => Promise<VaultDeployment>;
  disabled?: boolean;
}

export function CreateVault({ onCreate, disabled }: CreateVaultProps) {
  const [form, setForm] = useState<PolicyForm>({
    budgetAda: "", period: "day", recipients: [], maxNetworkFeeAda: "2", initialDepositAda: "",
  });
  const [recipient, setRecipient] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof PolicyForm, string>>>({});
  const [status, setStatus] = useState<string | null>(null);

  const set = <K extends keyof PolicyForm>(k: K, v: PolicyForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = validatePolicyForm(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    if (!onCreate) return setStatus("Vault creation is not wired yet.");
    try {
      const d = await onCreate(r.policy);
      setStatus(`Created vault ${d.vaultAddress}`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <form onSubmit={submit} className="card">
      <h2>Create vault</h2>
      <label>Budget (ADA)<input value={form.budgetAda} onChange={(e) => set("budgetAda", e.target.value)} /></label>
      {errors.budgetAda && <p className="error">{errors.budgetAda}</p>}
      <label>Period
        <select value={form.period} onChange={(e) => set("period", e.target.value as PolicyForm["period"])}>
          <option value="day">day</option><option value="week">week</option>
        </select>
      </label>
      <label>Max network fee (ADA)<input value={form.maxNetworkFeeAda} onChange={(e) => set("maxNetworkFeeAda", e.target.value)} /></label>
      {errors.maxNetworkFeeAda && <p className="error">{errors.maxNetworkFeeAda}</p>}
      <label>Initial deposit (ADA)<input value={form.initialDepositAda} onChange={(e) => set("initialDepositAda", e.target.value)} /></label>
      {errors.initialDepositAda && <p className="error">{errors.initialDepositAda}</p>}
      <label>Allowed recipients
        <span className="row">
          <input value={recipient} placeholder="addr_test1..." onChange={(e) => setRecipient(e.target.value)} />
          <button type="button" onClick={() => { if (recipient.trim()) { set("recipients", [...form.recipients, recipient.trim()]); setRecipient(""); } }}>Add</button>
        </span>
      </label>
      <ul>
        {form.recipients.map((r, i) => (
          <li key={r + i}><code>{r}</code>{" "}
            <button type="button" onClick={() => set("recipients", form.recipients.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
      </ul>
      {errors.recipients && <p className="error">{errors.recipients}</p>}
      <button type="submit" disabled={disabled}>Create vault</button>
      {status && <p>{status}</p>}
    </form>
  );
}
