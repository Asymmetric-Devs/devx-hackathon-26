import { useState } from "react";
import type { Policy, PolicyForm, StoredVault } from "../types";
import { validatePolicyForm } from "../validation";
import { explorerTx } from "../logic";
import type { CreateStep } from "../vaultService";

export interface CreateVaultProps {
  onCreate?: (policy: Policy, onStep: (step: CreateStep, phase: "signing" | "done", txHash?: string) => void) => Promise<StoredVault>;
  disabled?: boolean;
}

const STEPS: { id: CreateStep; label: string }[] = [
  { id: "settings", label: "1. Launch settings" },
  { id: "mint", label: "2. Mint vault NFT and fund the agent" },
  { id: "fund", label: "3. Deposit into the vault" },
];

export function CreateVault({ onCreate, disabled }: CreateVaultProps) {
  const [form, setForm] = useState<PolicyForm>({
    budgetAda: "", period: "day", recipients: [], maxNetworkFeeAda: "2", initialDepositAda: "",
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
      <button type="submit" disabled={disabled || busy}>{busy ? "Creating..." : "Create vault"}</button>
      {Object.keys(steps).length > 0 && (
        <ol className="steps">
          {STEPS.map((st) => {
            const s = steps[st.id];
            return (
              <li key={st.id}>
                {st.label}{" "}
                {s?.phase === "signing" && <em>sign in your wallet, then waiting for confirmation...</em>}
                {s?.phase === "done" && s.txHash && <a href={explorerTx(s.txHash)} target="_blank" rel="noreferrer">{s.txHash.slice(0, 16)}...</a>}
              </li>
            );
          })}
        </ol>
      )}
      {status && <p className="error">{status}</p>}
      {created && (
        <div>
          <p>Vault created.</p>
          <p>Address <code>{created.vaultAddress}</code></p>
          <p>Policy id <code>{created.policyId}</code></p>
          <p>Agent <code>{created.deployment.agentAddress}</code></p>
        </div>
      )}
    </form>
  );
}
