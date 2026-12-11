import type { VaultDeployment } from "../types";

/** Live vault state; ticket 04 fills this from the off-chain query API. */
export interface VaultState {
  balanceLovelace: bigint;
  budgetUsedLovelace: bigint;
  budgetLovelace: bigint;
  accruedFeeLovelace: bigint;
  maxAccruedFeeLovelace: bigint;
  agentAddress: string;
  history: { txHash: string; kind: string; at: string }[];
}

export interface DashboardProps {
  deployment: VaultDeployment | null;
  state?: VaultState;
}

export function Dashboard({ deployment, state }: DashboardProps) {
  return (
    <section className="card">
      <h2>Dashboard</h2>
      {!deployment ? <p>No vault selected.</p> : (
        <>
          <p>Vault <code>{deployment.vaultAddress}</code></p>
          {!state && <p>Vault state not loaded.</p>}
        </>
      )}
    </section>
  );
}
