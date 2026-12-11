import type { VaultState } from "@agentvault/off-chain";
import type { StoredVault } from "../types";
import type { ActivityItem } from "../vaultService";
import { VaultOverview } from "./VaultOverview";

export interface DashboardProps {
  vault: StoredVault | null;
  state: VaultState | null;
  activity: ActivityItem[] | null;
  error: string | null;
  loading: boolean;
  now: number;
  onRefresh: () => void;
}

export function Dashboard({ vault, ...rest }: DashboardProps) {
  if (!vault) return <p className="muted">No vault yet. Create one in the previous tab.</p>;
  return <VaultOverview deployment={vault.deployment} vaultAddress={vault.vaultAddress} {...rest} />;
}
