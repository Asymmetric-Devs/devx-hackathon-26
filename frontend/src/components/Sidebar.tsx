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
    <aside className="flex w-full shrink-0 flex-col justify-between border-b border-[var(--ink-primary)] bg-[var(--bg-surface)] lg:min-h-screen lg:w-[268px] lg:border-r lg:border-b-0">
      <div>
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3.5">
          <button
            type="button"
            onClick={onBackToLanding}
            className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-80"
          >
            <BrandMark />
            <div>
              <div className="font-display text-[15.5px] font-bold tracking-[-0.03em] text-[var(--ink-primary)]">
                CardanoStream
              </div>
              <div className="font-mono-tabular text-[10px] font-medium tracking-[0.04em] text-[var(--ink-muted)] uppercase">
                {mode === "live"
                  ? `${t.sidebar.cardanoPrefix} ${network}`
                  : t.sidebar.sandboxLedger}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono-tabular text-[10px] font-semibold tracking-[0.04em] text-[var(--ink-secondary)] uppercase transition-colors hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-3 w-3" />
            <span>{t.common.backToOverview}</span>
          </button>
        </div>

        <nav className="flex divide-x divide-[var(--border-hairline)] overflow-x-auto border-b border-[var(--border-hairline)] lg:flex-col lg:divide-x-0 lg:divide-y">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex min-w-fit items-center justify-between px-4 py-3.5 text-left transition-colors ${
                  active
                    ? "bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
                    : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)]/60 hover:text-[var(--ink-primary)]"
                }`}
              >
                {active ? (
                  <span
                    className="absolute inset-y-0 left-0 w-[3px] bg-[var(--accent-chrono)]"
                    aria-hidden="true"
                  />
                ) : null}
                <div className="flex items-center gap-2.5">
                  <span
                    className={`font-mono-tabular text-[10.5px] font-semibold ${
                      active
                        ? "text-[var(--accent-chrono)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    [{item.num}]
                  </span>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? "text-[var(--ink-primary)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  />
                  <div>
                    <div className="font-display text-[13.5px] leading-tight font-bold">
                      {item.label}
                    </div>
                    <div className="hidden text-[11px] text-[var(--ink-muted)] lg:block">
                      {item.caption}
                    </div>
                  </div>
                </div>
                {item.count !== undefined ? (
                  <span className="font-mono-tabular ml-2 border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-primary)]">
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="hidden border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 lg:block">
        <div className="mb-2.5 flex items-center gap-1.5 font-mono-tabular text-[10.5px] font-semibold tracking-[0.08em] text-[var(--ink-primary)] uppercase">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-chrono)]" />
          <span>{t.sidebar.validatorsTitle}</span>
        </div>

        <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px]">
          <div className="px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                stream_vault
              </span>
              <button
                type="button"
                onClick={() => copyHash("vault", streamVaultHash)}
                className="text-[var(--ink-muted)] hover:text-[var(--accent-chrono)]"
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

          <div className="px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                payroll_guard
              </span>
              <button
                type="button"
                onClick={() => copyHash("guard", payrollGuardHash)}
                className="text-[var(--ink-muted)] hover:text-[var(--accent-chrono)]"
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
