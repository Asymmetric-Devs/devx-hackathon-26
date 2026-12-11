import type { VaultState } from "@agentvault/off-chain";
import type { StoredVault } from "../types";
import type { ActivityItem } from "../vaultService";
import { VaultOverview, activityRows } from "./VaultOverview";
import { useI18n } from "../i18n";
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
  const { t, locale } = useI18n();
  if (!vault) return <p className="empty-note">{t("noVaultCreate")}</p>;
  return (
    <div className="stack">
      <VaultOverview deployment={vault.deployment} vaultAddress={vault.vaultAddress} title={t("yourVault")} {...rest} />
      <h3 className="sub-h">{t("actTitle")}</h3>
      <Ledger rows={activityRows(activity, t, locale)} empty={t("noTx")} />
    </div>
  );
}
