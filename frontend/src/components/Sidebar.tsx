import { useState } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  Check,
  Copy,
  ShieldCheck,
  Waves,
} from "lucide-react";

import { formatShortHash } from "../lib/cardano";
import type { ActiveTab, AppMode } from "../types";

type SidebarProps = {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  mode: AppMode;
  network: string;
  streamVaultHash: string;
  payrollGuardHash: string;
  incomingCount: number;
  outgoingCount: number;
};

export function Sidebar({
  activeTab,
  onSelectTab,
  mode,
  network,
  streamVaultHash,
  payrollGuardHash,
  incomingCount,
  outgoingCount,
}: SidebarProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyHash = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard permission errors.
    }
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    caption: string;
    icon: typeof Activity;
    count?: number;
  }> = [
    {
      id: "streams",
      label: "My Streams",
      caption: "Live accrued claims",
      icon: Activity,
      count: incomingCount,
    },
    {
      id: "payroll",
      label: "Payroll & Treasury",
      caption: "Smart Wallet desk",
      icon: Building2,
      count: outgoingCount,
    },
    {
      id: "analytics",
      label: "Analytics & Runway",
      caption: "Burn rate & CSV export",
      icon: BarChart3,
    },
  ];

  return (
    <aside className="flex w-full shrink-0 flex-col justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] lg:min-h-screen lg:w-[252px] lg:border-r lg:border-b-0">
      <div>
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--ink-primary)] text-white">
              <Waves className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
                CardanoStream
              </div>
              <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                {mode === "live" ? `Cardano ${network}` : "Local sandbox ledger"}
              </div>
            </div>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col lg:gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex min-w-fit items-center justify-between rounded-md px-3 py-2.5 text-left transition-colors ${
                  active
                    ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[inset_0_0_0_1px_var(--border-hairline)]"
                    : "text-[var(--ink-secondary)] hover:bg-white/60 hover:text-[var(--ink-primary)]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? "text-[var(--accent-cobalt)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  />
                  <div>
                    <div className="text-[13.5px] font-semibold leading-tight">
                      {item.label}
                    </div>
                    <div className="hidden text-[11px] text-[var(--ink-muted)] lg:block">
                      {item.caption}
                    </div>
                  </div>
                </div>
                {item.count !== undefined ? (
                  <span className="font-mono-tabular ml-2 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="hidden border-t border-[var(--border-hairline)] p-4 lg:block">
        <div className="mb-2.5 flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink-primary)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
          <span>Plutus V3 Validators</span>
        </div>

        <div className="space-y-2 text-[11.5px]">
          <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--ink-secondary)]">
                stream_vault
              </span>
              <button
                type="button"
                onClick={() => copyHash("vault", streamVaultHash)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                title="Copy stream_vault hash"
              >
                {copiedKey === "vault" ? (
                  <Check className="h-3 w-3 text-[var(--accent-emerald)]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
            <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--ink-muted)]">
              {formatShortHash(streamVaultHash, 10, 6)}
            </div>
          </div>

          <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--ink-secondary)]">
                payroll_guard
              </span>
              <button
                type="button"
                onClick={() => copyHash("guard", payrollGuardHash)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                title="Copy payroll_guard hash"
              >
                {copiedKey === "guard" ? (
                  <Check className="h-3 w-3 text-[var(--accent-emerald)]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
            <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--ink-muted)]">
              {formatShortHash(payrollGuardHash, 10, 6)}
            </div>
          </div>
        </div>

        <div className="mt-3 text-[11px] leading-relaxed text-[var(--ink-muted)]">
          Built on IOG ContractsLibrary v0.2.0 (Settings, SmartWallet, LinearVesting).
        </div>
      </div>
    </aside>
  );
}
