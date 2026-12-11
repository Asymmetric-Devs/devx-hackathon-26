import type { VaultState } from "@agentvault/off-chain";
import type { StoredVault } from "../types";
import type { ActivityItem } from "../vaultService";
import { VaultOverview, activityRows } from "./VaultOverview";
import { Ledger } from "../components/Ledger";

export interface DashboardProps {
  vault: StoredVault | null;
  state: VaultState | null;
  activity: ActivityItem[] | null;
  error: string | null;
  loading: boolean;
  now: number;
  onRefresh: () => void;
}

export function Dashboard({ vault, activity, ...rest }: DashboardProps) {
  if (!vault) return <p className="empty-note">No vault yet. Create one first and it shows up here.</p>;
  return (
    <div className="stack">
      <VaultOverview deployment={vault.deployment} vaultAddress={vault.vaultAddress} title="Your vault" {...rest} />
      <h3 className="sub-h">Activity</h3>
      <Ledger rows={activityRows(activity)} empty="No transactions yet." />
    </div>
  );
}
