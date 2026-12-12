import { useState } from "react";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Building2,
  Check,
  Copy,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
} from "lucide-react";
import type { StreamProtocolParams } from "devx-hackathon-26-off-chain";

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
  protocolParams: StreamProtocolParams;
  onToggleSandboxPause?: () => void;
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
  protocolParams,
  onToggleSandboxPause,
  streamVaultHash,
  payrollGuardHash,
  incomingCount,
  outgoingCount,
}: SidebarProps) {
  const { t } = useI18n();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const feePct = (protocolParams.feeBps / 100).toFixed(2);
  const minFeeAda = (Number(protocolParams.minFeeLovelace) / 1_000_000).toFixed(
    1,
  );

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
    <aside className="flex w-full shrink-0 flex-col justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:min-h-screen lg:w-[260px] lg:border-r lg:border-b-0">
      <div>
        {/* Brand Header aligned pixel-for-pixel with TopBar h-14 */}
        <div className="flex h-14 items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4">
          <button
            type="button"
            onClick={onBackToLanding}
            className="flex min-w-0 items-center gap-2 text-left transition-opacity hover:opacity-80"
          >
            <BrandMark />
            <div className="min-w-0">
              <div className="font-display truncate text-[14.5px] leading-tight font-bold tracking-[-0.03em] text-[var(--ink-primary)]">
                CardanoStream
              </div>
              <div className="font-mono-tabular truncate text-[9.5px] font-medium tracking-[0.05em] text-[var(--ink-muted)] uppercase">
                {mode === "live"
                  ? `${t.sidebar.cardanoPrefix} ${network}`
                  : t.sidebar.sandboxLedger}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono-tabular text-[10px] font-semibold tracking-[0.04em] whitespace-nowrap text-[var(--ink-secondary)] uppercase transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-3 w-3" />
            <span>{t.common.backToOverview}</span>
          </button>
        </div>

        {/* Sculpted Instrument Navigation */}
        <nav className="flex gap-1.5 overflow-x-auto p-2.5 lg:flex-col lg:gap-1 lg:p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex min-w-fit items-center justify-between rounded-[8px] border px-3 py-2.5 text-left transition-all ${
                  active
                    ? "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] shadow-xs"
                    : "border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)]/70 hover:text-[var(--ink-primary)]"
                }`}
              >
                {active ? (
                  <span
                    className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-[var(--accent-chrono)]"
                    aria-hidden="true"
                  />
                ) : null}
                <div className="flex items-center gap-2.5">
                  <span
                    className={`font-mono-tabular text-[10px] font-semibold ${
                      active
                        ? "text-[var(--accent-chrono)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {item.num}
                  </span>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? "text-[var(--ink-primary)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="font-display text-[13px] leading-tight font-bold whitespace-nowrap">
                      {item.label}
                    </div>
                    <div className="hidden truncate text-[11px] text-[var(--ink-muted)] lg:block">
                      {item.caption}
                    </div>
                  </div>
                </div>
                {item.count !== undefined ? (
                  <span
                    className={`font-mono-tabular ml-2 rounded-[5px] border px-1.5 py-0.5 text-[10.5px] font-semibold ${
                      active
                        ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Telemetry Chassis (Settings + Validators) */}
      <div className="hidden space-y-3 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/65 p-3.5 lg:block">
        {/* Protocol Settings & Circuit Breaker Module */}
        <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-tabular text-[10px] font-semibold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
              {t.topbar.protocolFee}
            </span>
            {protocolParams.pauseProtocol ? (
              <span className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--accent-amber-bg)] px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold text-[var(--accent-amber)] uppercase">
                <PauseCircle className="h-2.5 w-2.5" />
                Paused
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-mono-tabular text-[9.5px] font-semibold text-[var(--ink-primary)] uppercase">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--accent-chrono)]" />
                {t.topbar.settingsLive}
              </span>
            )}
          </div>

          <div className="font-mono-tabular mt-1.5 flex items-baseline justify-between text-[var(--ink-primary)]">
            <span className="text-[14px] font-semibold">{feePct}%</span>
            <span className="text-[10.5px] text-[var(--ink-muted)]">
              {t.topbar.minFeePrefix} {minFeeAda} ADA
            </span>
          </div>

          {mode === "sandbox" && onToggleSandboxPause ? (
            <button
              type="button"
              onClick={onToggleSandboxPause}
              title={t.topbar.pauseTooltip}
              className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-[6px] border px-2 py-1.5 font-mono-tabular text-[10px] font-semibold uppercase transition-colors ${
                protocolParams.pauseProtocol
                  ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)] hover:opacity-90"
                  : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {protocolParams.pauseProtocol ? (
                <>
                  <PlayCircle className="h-3 w-3" />
                  {t.topbar.unpause}
                </>
              ) : (
                <>
                  <PauseCircle className="h-3 w-3" />
                  {t.topbar.simulatePause}
                </>
              )}
            </button>
          ) : null}
        </div>

        {/* Plutus V3 Validators Module */}
        <div>
          <div className="mb-2 flex items-center gap-1.5 font-mono-tabular text-[10px] font-semibold tracking-[0.08em] text-[var(--ink-primary)] uppercase">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-chrono)]" />
            <span>{t.sidebar.validatorsTitle}</span>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px]">
            <div className="px-2.5 py-2">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                  stream_vault
                </span>
                <button
                  type="button"
                  onClick={() => copyHash("vault", streamVaultHash)}
                  className="text-[var(--ink-muted)] transition-colors hover:text-[var(--accent-chrono)]"
                  title={t.sidebar.copyVaultTitle}
                >
                  {copiedKey === "vault" ? (
                    <Check className="h-3 w-3 text-[var(--accent-emerald)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              </div>
              <div className="font-mono-tabular mt-0.5 text-[10px] text-[var(--ink-muted)]">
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
                  className="text-[var(--ink-muted)] transition-colors hover:text-[var(--accent-chrono)]"
                  title={t.sidebar.copyGuardTitle}
                >
                  {copiedKey === "guard" ? (
                    <Check className="h-3 w-3 text-[var(--accent-emerald)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              </div>
              <div className="font-mono-tabular mt-0.5 text-[10px] text-[var(--ink-muted)]">
                {formatShortHash(payrollGuardHash, 10, 6)}
              </div>
            </div>
          </div>

          <div className="mt-2.5 text-[10.5px] leading-relaxed text-[var(--ink-muted)]">
            {t.sidebar.builtOn}
          </div>
        </div>
      </div>
    </aside>
  );
}
