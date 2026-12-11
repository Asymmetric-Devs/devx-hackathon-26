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
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ink-primary)] bg-[var(--bg-surface)] px-5 py-3">
      <div className="flex flex-wrap items-center gap-2.5 text-[11.5px]">
        <div className="inline-flex border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono-tabular">
          <button
            type="button"
            onClick={() => onToggleMode("sandbox")}
            className={`px-3 py-1 text-[11px] font-semibold uppercase transition-colors ${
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
            className={`border-l border-[var(--border-hairline)] px-3 py-1 text-[11px] font-semibold uppercase transition-colors ${
              mode === "live"
                ? "bg-[var(--accent-chrono)] text-white"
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
          <span className="inline-flex items-center gap-1.5 border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-[var(--accent-amber)] uppercase">
            <PauseCircle className="h-3.5 w-3.5" />
            {t.topbar.opensPaused}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-[var(--ink-primary)] uppercase">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--accent-chrono)]" />
            {t.topbar.settingsLive}
          </span>
        )}

        {mode === "sandbox" && onToggleSandboxPause ? (
          <button
            type="button"
            onClick={onToggleSandboxPause}
            className="inline-flex items-center gap-1 border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-[var(--ink-secondary)] uppercase transition-colors hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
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
            className="inline-flex items-center gap-1.5 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--ink-secondary)] uppercase hover:border-[var(--ink-primary)] disabled:opacity-50"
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
          className="inline-flex items-center gap-1.5 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--ink-secondary)] uppercase transition-colors hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {t.common.preprodKey}
        </button>

        <button
          type="button"
          onClick={onOpenWalletModal}
          className={`inline-flex items-center gap-2 border px-3 py-1.5 font-mono-tabular text-[11px] font-semibold uppercase transition-colors ${
            wallet
              ? "border-[var(--ink-primary)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
              : "border-[var(--accent-chrono)] bg-[var(--accent-chrono)] text-white hover:bg-[var(--accent-chrono-hover)]"
          }`}
        >
          <Wallet className="h-3.5 w-3.5" />
          {wallet ? (
            <span>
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
