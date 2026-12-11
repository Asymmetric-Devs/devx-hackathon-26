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

import {
  type ConnectedWalletState,
  formatShortHash,
} from "../lib/cardano";
import type { AppMode } from "../types";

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
  const feePct = (protocolParams.feeBps / 100).toFixed(2);
  const minFeeAda = (Number(protocolParams.minFeeLovelace) / 1_000_000).toFixed(1);

  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-3">
      <div className="flex flex-wrap items-center gap-2.5 text-[12.5px]">
        <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5">
          <button
            type="button"
            onClick={() => onToggleMode("sandbox")}
            className={`rounded px-2.5 py-1 text-[12px] font-semibold transition-colors ${
              mode === "sandbox"
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Local Sandbox
          </button>
          <button
            type="button"
            onClick={() =>
              canUseLive ? onToggleMode("live") : onOpenProviderModal()
            }
            className={`rounded px-2.5 py-1 text-[12px] font-semibold transition-colors ${
              mode === "live"
                ? "bg-[var(--accent-cobalt)] text-white"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Cardano Preprod
          </button>
        </div>

        <span className="hidden h-4 w-px bg-[var(--border-hairline)] sm:inline-block" />

        <div className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
          <span>Protocol fee</span>
          <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
            {feePct}%
          </span>
          <span className="text-[var(--ink-muted)]">(min {minFeeAda} ADA)</span>
        </div>

        <span className="hidden h-4 w-px bg-[var(--border-hairline)] sm:inline-block" />

        {protocolParams.pauseProtocol ? (
          <span className="inline-flex items-center gap-1.5 rounded border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2 py-0.5 text-[12px] font-medium text-[var(--accent-amber)]">
            <PauseCircle className="h-3.5 w-3.5" />
            Opens paused (claims active)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-0.5 text-[12px] font-medium text-[var(--accent-emerald)]">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--accent-emerald)]" />
            Settings live
          </span>
        )}

        {mode === "sandbox" && onToggleSandboxPause ? (
          <button
            type="button"
            onClick={onToggleSandboxPause}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:border-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            title="Test protocol circuit breaker from Settings"
          >
            {protocolParams.pauseProtocol ? (
              <>
                <PlayCircle className="h-3 w-3" />
                Unpause
              </>
            ) : (
              <>
                <PauseCircle className="h-3 w-3" />
                Simulate pause
              </>
            )}
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        {mode === "live" && onRefreshLive ? (
          <button
            type="button"
            onClick={onRefreshLive}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            Sync chain
          </button>
        ) : null}

        <button
          type="button"
          onClick={onOpenProviderModal}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Preprod key
        </button>

        <button
          type="button"
          onClick={onOpenWalletModal}
          className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
            wallet
              ? "border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-slate-200/70"
              : "bg-[var(--accent-cobalt)] text-white hover:bg-[var(--accent-cobalt-hover)]"
          }`}
        >
          <Wallet className="h-3.5 w-3.5" />
          {wallet ? (
            <span className="font-mono-tabular">
              {formatShortHash(wallet.address, 8, 5)} ·{" "}
              {Number(formatLovelaceAsAda(wallet.balanceLovelace)).toLocaleString(
                "en-US",
                { maximumFractionDigits: 1 },
              )}{" "}
              ADA
            </span>
          ) : (
            <span>Connect wallet</span>
          )}
        </button>
      </div>
    </header>
  );
}
