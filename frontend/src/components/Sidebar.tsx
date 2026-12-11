import { useState } from "react";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Building2,
  Check,
  Copy,
  ShieldCheck,
} from "lucide-react";

import { useI18n } from "../i18n";
import { formatShortHash } from "../lib/cardano";
import type { ActiveTab, AppMode } from "../types";
import { BrandMark } from "./ThemeLangControls";

type SidebarProps = {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onBackToLanding: () => void;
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
  onBackToLanding,
  mode,
  network,
  streamVaultHash,
  payrollGuardHash,
  incomingCount,
  outgoingCount,
}: SidebarProps) {
  const { t } = useI18n();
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
    num: string;
    label: string;
    caption: string;
    icon: typeof Activity;
    count?: number;
  }> = [
    {
      id: "streams",
      num: "01",
      label: t.sidebar.streamsLabel,
      caption: t.sidebar.streamsCaption,
      icon: Activity,
      count: incomingCount,
    },
    {
      id: "payroll",
      num: "02",
      label: t.sidebar.payrollLabel,
      caption: t.sidebar.payrollCaption,
      icon: Building2,
      count: outgoingCount,
    },
    {
      id: "analytics",
      num: "03",
      label: t.sidebar.analyticsLabel,
      caption: t.sidebar.analyticsCaption,
      icon: BarChart3,
    },
  ];

  return (
    <aside className="flex w-full shrink-0 flex-col justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] lg:min-h-screen lg:w-[264px] lg:border-r lg:border-b-0">
      <div>
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <button
            type="button"
            onClick={onBackToLanding}
            className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-80"
          >
            <BrandMark />
            <div>
              <div className="font-display text-[15.5px] font-bold tracking-[-0.025em] text-[var(--ink-primary)]">
                CardanoStream
              </div>
              <div className="font-mono-tabular text-[10.5px] font-medium text-[var(--ink-muted)]">
                {mode === "live"
                  ? `${t.sidebar.cardanoPrefix} ${network}`
                  : t.sidebar.sandboxLedger}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono-tabular text-[10.5px] font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-3 w-3" />
            <span>{t.common.backToOverview}</span>
          </button>
        </div>

        <nav className="flex gap-1.5 overflow-x-auto p-3 lg:flex-col lg:gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex min-w-fit items-center justify-between rounded-sm px-3 py-2.5 text-left transition-colors ${
                  active
                    ? "border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                    : "border border-transparent text-[var(--ink-secondary)] hover:border-[var(--border-hairline)] hover:bg-[var(--bg-surface)]/55 hover:text-[var(--ink-primary)]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`font-mono-tabular text-[10.5px] font-semibold ${
                      active
                        ? "text-[var(--accent-cobalt)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {item.num}
                  </span>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? "text-[var(--accent-cobalt)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  />
                  <div>
                    <div className="font-display text-[13.5px] leading-tight font-semibold">
                      {item.label}
                    </div>
                    <div className="hidden text-[11px] text-[var(--ink-muted)] lg:block">
                      {item.caption}
                    </div>
                  </div>
                </div>
                {item.count !== undefined ? (
                  <span className="font-mono-tabular ml-2 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="hidden border-t border-[var(--border-hairline)] p-4 lg:block">
        <div className="mb-2.5 flex items-center gap-1.5 font-mono-tabular text-[11px] font-semibold tracking-[0.06em] text-[var(--ink-primary)] uppercase">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
          <span>{t.sidebar.validatorsTitle}</span>
        </div>

        <div className="space-y-2 text-[11.5px]">
          <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular font-medium text-[var(--ink-secondary)]">
                stream_vault
              </span>
              <button
                type="button"
                onClick={() => copyHash("vault", streamVaultHash)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                title={t.sidebar.copyVaultTitle}
              >
                {copiedKey === "vault" ? (
                  <Check className="h-3 w-3 text-[var(--accent-emerald)]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
            <div className="font-mono-tabular mt-0.5 text-[10.5px] text-[var(--ink-muted)]">
              {formatShortHash(streamVaultHash, 10, 6)}
            </div>
          </div>

          <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular font-medium text-[var(--ink-secondary)]">
                payroll_guard
              </span>
              <button
                type="button"
                onClick={() => copyHash("guard", payrollGuardHash)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                title={t.sidebar.copyGuardTitle}
              >
                {copiedKey === "guard" ? (
                  <Check className="h-3 w-3 text-[var(--accent-emerald)]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
            <div className="font-mono-tabular mt-0.5 text-[10.5px] text-[var(--ink-muted)]">
              {formatShortHash(payrollGuardHash, 10, 6)}
            </div>
          </div>
        </div>

        <div className="mt-3 text-[11px] leading-relaxed text-[var(--ink-muted)]">
          {t.sidebar.builtOn}
        </div>
      </div>
    </aside>
  );
}
