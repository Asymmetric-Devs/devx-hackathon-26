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
  onRefreshLive,
  isSyncing,
}: TopBarProps) {
  const { t, locale } = useI18n();
  const feePct = (protocolParams.feeBps / 100).toFixed(2);
  const minFeeAda = (Number(protocolParams.minFeeLovelace) / 1_000_000).toFixed(
    1,
  );

  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 px-5 py-3 backdrop-blur-sm">
      <div className="flex flex-wrap items-center gap-2.5 text-[12px]">
        <div className="inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5">
          <button
            type="button"
            onClick={() => onToggleMode("sandbox")}
            className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${
              mode === "sandbox"
                ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {t.common.localSandbox}
          </button>
          <button
            type="button"
            onClick={() =>
              canUseLive ? onToggleMode("live") : onOpenProviderModal()
            }
            className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${
              mode === "live"
                ? "bg-[var(--accent-cobalt)] text-white"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {t.common.cardanoPreprod}
          </button>
        </div>

        <span className="hidden h-4 w-px bg-[var(--border-hairline)] sm:inline-block" />

        <div className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
          <span>{t.topbar.protocolFee}</span>
          <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
            {feePct}%
          </span>
          <span className="text-[var(--ink-muted)]">
            ({t.topbar.minFeePrefix} {minFeeAda} ADA)
          </span>
        </div>

        <span className="hidden h-4 w-px bg-[var(--border-hairline)] sm:inline-block" />

        {protocolParams.pauseProtocol ? (
          <span className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[var(--accent-amber)]">
            <PauseCircle className="h-3.5 w-3.5" />
            {t.topbar.opensPaused}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[var(--accent-emerald)]">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--accent-emerald)]" />
            {t.topbar.settingsLive}
          </span>
        )}

        {mode === "sandbox" && onToggleSandboxPause ? (
          <button
            type="button"
            onClick={onToggleSandboxPause}
            className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            title={t.topbar.pauseTooltip}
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

      <div className="flex flex-wrap items-center gap-2">
        <ThemeLangControls compact />

        {mode === "live" && onRefreshLive ? (
          <button
            type="button"
            onClick={onRefreshLive}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`}
            />
            {t.common.syncChain}
          </button>
        ) : null}

        <button
          type="button"
          onClick={onOpenProviderModal}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {t.common.preprodKey}
        </button>

        <button
          type="button"
          onClick={onOpenWalletModal}
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-opacity ${
            wallet
              ? "border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:opacity-90"
              : "bg-[var(--ink-primary)] text-[var(--bg-surface)] hover:opacity-90"
          }`}
        >
          <Wallet className="h-3.5 w-3.5" />
          {wallet ? (
            <span className="font-mono-tabular">
              {formatShortHash(wallet.address, 8, 5)} ·{" "}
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
