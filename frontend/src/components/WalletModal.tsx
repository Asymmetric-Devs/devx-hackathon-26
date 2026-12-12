import { useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, LogOut, RefreshCw, Wallet, X } from "lucide-react";
import { formatLovelaceAsAda } from "devx-hackathon-26-off-chain";

import { useI18n } from "../i18n";
import {
  connectCip30Wallet,
  type ConnectedWalletState,
  discoverCip30Wallets,
  formatShortHash,
  type InstalledWalletInfo,
} from "../lib/cardano";

type WalletModalProps = {
  open: boolean;
  onClose: () => void;
  connected: ConnectedWalletState | null;
  onConnected: (wallet: ConnectedWalletState) => void;
  onDisconnect: () => void;
  expectedNetworkId: number;
};

export function WalletModal({
  open,
  onClose,
  connected,
  onConnected,
  onDisconnect,
  expectedNetworkId,
}: WalletModalProps) {
  const { t, locale } = useI18n();
  const [wallets, setWallets] = useState<InstalledWalletInfo[]>([]);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setWallets(discoverCip30Wallets());
  }, [open]);

  if (!open) return null;

  const handleConnect = async (info: InstalledWalletInfo) => {
    setConnectingId(info.id);
    setError(null);
    try {
      const state = await connectCip30Wallet(info);
      onConnected(state);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "info" in err
            ? String((err as { info: unknown }).info)
            : t.walletModal.rejectedFallback;
      setError(msg);
    } finally {
      setConnectingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wallet-modal-title"
        className="instrument-shell w-full max-w-md text-[var(--ink-primary)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[var(--accent-chrono)]" />
            <h2
              id="wallet-modal-title"
              className="font-display text-[16px] font-bold text-[var(--ink-primary)]"
            >
              {t.walletModal.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {connected ? (
            <div className="space-y-4">
              <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-[var(--ink-primary)]">
                    {connected.name}
                  </span>
                  <span className="font-mono-tabular text-[11.5px] text-[var(--ink-secondary)]">
                    {connected.networkId === 0
                      ? t.walletModal.testnetLabel
                      : t.walletModal.mainnetLabel}
                  </span>
                </div>
                <div className="font-mono-tabular mt-1.5 text-[12px] text-[var(--ink-secondary)]">
                  {formatShortHash(connected.address, 16, 12)}
                </div>
                <div className="font-mono-tabular mt-2 text-[14px] font-semibold text-[var(--ink-primary)]">
                  {formatLovelaceAsAda(connected.balanceLovelace)} ADA
                </div>
              </div>

              {connected.networkId !== expectedNetworkId ? (
                <div className="flex items-start gap-2 rounded-sm border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] p-3 text-[12.5px] text-[var(--accent-amber)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{t.walletModal.networkMismatch}</span>
                </div>
              ) : null}

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={connectingId !== null}
                  onClick={() =>
                    void handleConnect({
                      id: connected.id,
                      name: connected.name,
                      icon: connected.icon,
                      version: "1.0",
                    })
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 font-mono-tabular text-[12px] font-semibold text-[var(--ink-primary)] uppercase transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {locale === "es"
                    ? "Actualizar cuenta activa"
                    : "Refresh active wallet account"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onDisconnect();
                    onClose();
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-[7px] border border-[var(--accent-crimson-border)] bg-[var(--accent-crimson-bg)] px-4 py-2 font-mono-tabular text-[12px] font-semibold text-[var(--accent-crimson)] uppercase transition-opacity hover:opacity-85"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {t.walletModal.disconnect}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-[13px] text-[var(--ink-secondary)]">
                {t.walletModal.intro}
              </p>

              {error ? (
                <div className="rounded-sm border border-[var(--accent-crimson-border)] bg-[var(--accent-crimson-bg)] p-3 text-[12.5px] text-[var(--accent-crimson)]">
                  {error}
                </div>
              ) : null}

              {wallets.length > 0 ? (
                <div className="space-y-2">
                  {wallets.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      disabled={connectingId !== null}
                      onClick={() => handleConnect(w)}
                      className="flex w-full items-center justify-between rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--accent-cobalt)] hover:bg-[var(--bg-subtle)] disabled:opacity-60"
                    >
                      <div className="flex items-center gap-3">
                        {w.icon ? (
                          <img
                            src={w.icon}
                            alt={w.name}
                            className="h-6 w-6 rounded-xs"
                          />
                        ) : (
                          <Wallet className="h-5 w-5 text-[var(--ink-muted)]" />
                        )}
                        <div>
                          <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                            {w.name}
                          </div>
                          <div className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                            CIP-30 v{w.version}
                          </div>
                        </div>
                      </div>
                      <span className="text-[12px] font-semibold text-[var(--accent-cobalt)]">
                        {connectingId === w.id
                          ? t.walletModal.connecting
                          : t.walletModal.connect}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 text-[12.5px] text-[var(--ink-secondary)]">
                  <div className="font-semibold text-[var(--ink-primary)]">
                    {t.walletModal.noneTitle}
                  </div>
                  <p className="mt-1">{t.walletModal.noneBody}</p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <a
                      href="https://www.lace.io/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent-cobalt)] hover:underline"
                    >
                      Lace <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href="https://eternl.io/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent-cobalt)] hover:underline"
                    >
                      Eternl <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href="https://vespr.xyz/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent-cobalt)] hover:underline"
                    >
                      Vespr <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
