import type { VaultDeployment } from "../types";

export interface PaymentResult {
  ok: boolean;
  txHash?: string;
  /** On-chain rejection reason when `ok` is false. */
  reason?: string;
}

export interface AgentSimulatorProps {
  deployment: VaultDeployment | null;
  onValidPayment?: () => Promise<PaymentResult>;
  onMaliciousPayment?: (kind: "recipient" | "budget") => Promise<PaymentResult>;
}

export function AgentSimulator({ deployment }: AgentSimulatorProps) {
  return (
    <section className="card">
      <h2>Agent simulator</h2>
      {!deployment ? <p>No vault selected.</p> : <p>Agent <code>{deployment.agentAddress}</code></p>}
    </section>
  );
}
