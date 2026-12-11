import type { VaultDeployment, VaultState } from "@agentvault/off-chain";
import { ada, adaShort } from "../logic";
import { periodName } from "../insight";

/** How a payment is checked, drawn as an actual flow. Live values fill in when available. */
export function Flow({ deployment: d, state }: { deployment: VaultDeployment; state: VaultState | null }) {
  const n = d.policy.allowedRecipients.length;
  const checks = [
    { name: "Budget", rule: `${ada(d.policy.budgetLovelace)} ADA per ${periodName(d.policy.intervalMs)}`, live: state ? `${adaShort(state.periodSpent)} spent` : null },
    { name: "Recipients", rule: `${n} approved address${n === 1 ? "" : "es"}`, live: null },
    { name: "Fee cap", rule: `network fee up to ${ada(d.policy.maxNetworkFee)} ADA`, live: null },
    { name: "Protocol fee", rule: `${d.policy.feeBps / 100}% to the treasury`, live: state ? `${adaShort(state.accrued)} accrued` : null },
  ];
  return (
    <div className="flow" role="img" aria-label="Payment flow: the agent signs, the vault script runs four rule checks, and the payment is accepted or blocked.">
      <div className="flow-node">
        <span className="flow-k">1</span>
        <strong>Agent signs</strong>
        <span className="flow-s">Payment with the agent key. No human in the loop.</span>
      </div>
      <div className="flow-link" aria-hidden="true" />
      <div className="flow-node">
        <span className="flow-k">2</span>
        <strong>Vault script</strong>
        <span className="flow-s">Runs on every Cardano node. The owner cannot be bypassed.</span>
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
        <div className="end ok"><span className="mark" />Accepted<small>All four pass. Funds move.</small></div>
        <div className="end bad"><span className="mark" />Blocked<small>Any one fails. Nothing moves.</small></div>
      </div>
    </div>
  );
}
