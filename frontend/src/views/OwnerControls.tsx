import type { VaultDeployment } from "../types";

export interface OwnerControlsProps {
  deployment: VaultDeployment | null;
  onRevokeAgent?: () => Promise<string>;
  onCloseVault?: () => Promise<string>;
}

export function OwnerControls({ deployment }: OwnerControlsProps) {
  return (
    <section className="card">
      <h2>Owner controls</h2>
      {!deployment ? <p>No vault selected.</p> : <p>Revoke agent and close vault will appear here.</p>}
    </section>
  );
}
