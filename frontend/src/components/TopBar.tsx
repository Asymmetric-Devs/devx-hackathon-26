import {
  PauseCircle,
  PlayCircle,
  RefreshCw,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import {
  formatLovelaceAsAda,
  type StreamProtocolParams,
} from "devx-hackathon-26-off-chain";

import { useI18n } from "../i18n";
import {
  type ConnectedWalletState,
  formatShortHash,
} from "../lib/cardano";
import type { AppMode } from "../types";
import { ThemeLangControls } from "./ThemeLangControls";

type TopBarProps = {
  mode: AppMode;
  canUseLive: boolean;
  onToggleMode: (next: AppMode) => void;
  protocolParams: StreamProtocolParams;
  onToggleSandboxPause?: () => void;
  wallet: ConnectedWalletState | null;
  onOpenWalletModal: () => void;
  onOpenProviderModal: () => void;
  showProviderConfig?: boolean;
  onRefreshLive?: () => void;
  isSyncing: boolean;
};

export function TopBar({
  mode,
  canUseLive,
  onToggleMode,
  protocolParams,
  onToggleSandboxPause,
  wallet,
  onOpenWalletModal,
  onOpenProviderModal,
  showProviderConfig = true,
  onRefreshLive,
  isSyncing,
}: TopBarProps) {
  const { t, locale } = useI18n();
  const feePct = (protocolParams.feeBps / 100).toFixed(2);
  const minFeeAda = (Number(protocolParams.minFeeLovelace) / 1_000_000).toFixed(
    1,
  );
  const settingsTooltip = `${t.topbar.protocolFee} ${feePct}% (${t.topbar.minFeePrefix} ${minFeeAda} ADA) · ${
    protocolParams.pauseProtocol ? t.topbar.opensPaused : t.topbar.settingsLive
  }`;

  return (
    <header className="sticky top-0 z-20 flex h-14 flex-nowrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/90 px-4 backdrop-blur-md sm:px-5">
      {/* Left: Machined Mode Selector + Compact Protocol Telemetry Chip */}
      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <div
          className="inline-flex shrink-0 items-center rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 font-mono-tabular"
          role="group"
          aria-label="Network mode"
        >
          <button
            type="button"
            onClick={() =>
              canUseLive ? onToggleMode("live") : onOpenProviderModal()
            }
            title={t.common.cardanoPreprod}
            className={`rounded-[5px] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap uppercase transition-colors ${
              mode === "live"
                ? "bg-[var(--accent-chrono)] text-white shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Preprod
          </button>
          <button
            type="button"
            onClick={() => onToggleMode("sandbox")}
            title={t.common.localSandbox}
            className={`rounded-[5px] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap uppercase transition-colors ${
              mode === "sandbox"
                ? "bg-[var(--ink-primary)] text-[var(--bg-surface)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Demo
          </button>
        </div>

        <span
          title={settingsTooltip}
          className={`hidden shrink-0 items-center gap-1.5 rounded-[6px] border px-2 py-1 font-mono-tabular text-[11px] font-semibold whitespace-nowrap sm:inline-flex ${
            protocolParams.pauseProtocol
              ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]"
              : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
          }`}
        >
          {protocolParams.pauseProtocol ? (
            <>
              <PauseCircle className="h-3.5 w-3.5 shrink-0" />
              <span className="uppercase">
                {locale === "es" ? "Pausado" : "Paused"}
              </span>
            </>
          ) : (
            <>
              <span className="live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-chrono)]" />
              <span className="text-[var(--ink-primary)]">{feePct}%</span>
              <span className="hidden text-[var(--ink-muted)] xl:inline">
                · {t.topbar.settingsLive}
              </span>
            </>
          )}
        </span>

        {/* Mobile/tablet fallback for Sandbox pause (on lg+ it lives inside Sidebar) */}
        {mode === "sandbox" && onToggleSandboxPause ? (
          <button
            type="button"
            onClick={onToggleSandboxPause}
            title={t.topbar.pauseTooltip}
            aria-label={
              protocolParams.pauseProtocol
                ? t.topbar.unpause
                : t.topbar.simulatePause
            }
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] lg:hidden"
          >
            {protocolParams.pauseProtocol ? (
              <PlayCircle className="h-3.5 w-3.5" />
            ) : (
              <PauseCircle className="h-3.5 w-3.5" />
            )}
          </button>
        ) : null}
      </div>

      {/* Right: Single-Row Action Bar (never wraps on 1280px+ / 1366px+) */}
      <div className="flex shrink-0 flex-nowrap items-center gap-1.5 sm:gap-2">
        <ThemeLangControls compact />

        {mode === "live" && onRefreshLive ? (
          <button
            type="button"
            onClick={onRefreshLive}
            disabled={isSyncing}
            title={t.common.syncChain}
            aria-label={t.common.syncChain}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`}
            />
          </button>
        ) : null}

        {showProviderConfig ? (
          <button
            type="button"
            onClick={onOpenProviderModal}
            title={t.common.preprodKey}
            aria-label={t.common.preprodKey}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 font-mono-tabular text-[11px] font-semibold whitespace-nowrap text-[var(--ink-secondary)] uppercase transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">API</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onOpenWalletModal}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[7px] border px-3 font-mono-tabular text-[11px] font-semibold whitespace-nowrap uppercase transition-all active:translate-y-[0.5px] ${
            wallet
              ? "border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
              : "border-[var(--accent-chrono)] bg-[var(--accent-chrono)] text-white shadow-xs hover:bg-[var(--accent-chrono-hover)]"
          }`}
        >
          <Wallet className="h-3.5 w-3.5 shrink-0" />
          {wallet ? (
            <span>
              {formatShortHash(wallet.address, 6, 4)} ·{" "}
              {Number(
                formatLovelaceAsAda(wallet.balanceLovelace),
              ).toLocaleString(locale === "es" ? "es-AR" : "en-US", {
                maximumFractionDigits: 1,
              })}{" "}
              ADA
            </span>
          ) : (
            <span>{t.common.connectWallet}</span>
          )}
        </button>
      </div>
    </header>
  );
}
