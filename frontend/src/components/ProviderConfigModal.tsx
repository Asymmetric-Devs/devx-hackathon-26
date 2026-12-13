import { useEffect, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";

import { useI18n } from "../i18n";
import type {
  CardanoNetworkName,
  ProviderSettingsConfig,
  ProviderType,
} from "../types";

type ProviderConfigModalProps = {
  open: boolean;
  onClose: () => void;
  config: ProviderSettingsConfig;
  onSave: (next: ProviderSettingsConfig, switchToLive: boolean) => void;
};

export function ProviderConfigModal({
  open,
  onClose,
  config,
  onSave,
}: ProviderConfigModalProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<ProviderSettingsConfig>(config);

  useEffect(() => {
    if (open) setDraft(config);
  }, [open, config]);

  if (!open) return null;

  const canConnectLive =
    draft.settingsPolicyId.trim().length === 56 &&
    draft.settingsAddress.trim().startsWith("addr") &&
    (draft.providerType === "proxy"
      ? draft.proxyUrl.trim().length > 0
      : draft.providerType === "yaci"
        ? draft.indexerUrl.trim().length > 0
        : draft.providerKey.trim().length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="provider-modal-title"
        className="instrument-shell w-full max-w-lg text-[var(--ink-primary)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[var(--accent-chrono)]" />
            <h2
              id="provider-modal-title"
              className="font-display text-[16px] font-bold text-[var(--ink-primary)]"
            >
              {t.providerModal.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-[13px]">
          <p className="text-[var(--ink-secondary)]">
            {t.providerModal.intro1}{" "}
            <code className="font-mono-tabular">frontend/.env.local</code>.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                {t.providerModal.providerLabel}
              </span>
              <select
                value={draft.providerType === "proxy" ? "blockfrost" : draft.providerType}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    providerType: e.target.value as ProviderType,
                  })
                }
                className="w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-primary)]"
              >
                <option value="demeter">Demeter (Blockfrost API)</option>
                <option value="blockfrost">Blockfrost</option>
                <option value="koios">Koios</option>
                <option value="yaci">Local Yaci DevKit</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                {t.providerModal.networkLabel}
              </span>
              <select
                value={draft.network}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    network: e.target.value as CardanoNetworkName,
                  })
                }
                className="w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-primary)]"
              >
                <option value="preprod">Cardano Preprod</option>
                <option value="preview">Cardano Preview</option>
                <option value="devnet">Local Devnet</option>
                <option value="mainnet">Mainnet</option>
              </select>
            </label>
          </div>

          {draft.providerType === "yaci" ? (
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                {t.providerModal.indexerUrlLabel}
              </span>
              <input
                type="text"
                value={draft.indexerUrl}
                onChange={(e) =>
                  setDraft({ ...draft, indexerUrl: e.target.value })
                }
                placeholder="http://localhost:8080/api/v1/"
                className="font-mono-tabular w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12.5px] text-[var(--ink-primary)]"
              />
            </label>
          ) : (
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                {t.providerModal.apiKeyLabel}
              </span>
              <input
                type="password"
                value={draft.providerKey}
                onChange={(e) =>
                  setDraft({ ...draft, providerKey: e.target.value })
                }
                placeholder={t.providerModal.apiKeyPlaceholder}
                className="font-mono-tabular w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12.5px] text-[var(--ink-primary)]"
              />
            </label>
          )}

          <div className="border-t border-[var(--border-hairline)] pt-3">
            <div className="mb-2 text-[12px] font-semibold text-[var(--ink-primary)]">
              {t.providerModal.settingsSection}
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  {t.providerModal.policyIdLabel}
                </span>
                <input
                  type="text"
                  value={draft.settingsPolicyId}
                  onChange={(e) =>
                    setDraft({ ...draft, settingsPolicyId: e.target.value })
                  }
                  placeholder={t.providerModal.policyIdPlaceholder}
                  className="font-mono-tabular w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] text-[var(--ink-primary)]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  {t.providerModal.addressLabel}
                </span>
                <input
                  type="text"
                  value={draft.settingsAddress}
                  onChange={(e) =>
                    setDraft({ ...draft, settingsAddress: e.target.value })
                  }
                  placeholder="addr_test1w..."
                  className="font-mono-tabular w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] text-[var(--ink-primary)]"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              onClick={() => {
                onSave(draft, false);
                onClose();
              }}
              className="rounded-[7px] border border-[var(--border-hairline)] px-4 py-2 font-mono-tabular text-[11.5px] font-semibold text-[var(--ink-secondary)] uppercase transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              {t.providerModal.saveOnly}
            </button>
            <button
              type="button"
              disabled={!canConnectLive}
              onClick={() => {
                onSave(draft, true);
                onClose();
              }}
              className="rounded-[7px] border border-[var(--accent-chrono)] bg-[var(--accent-chrono)] px-4 py-2 font-mono-tabular text-[11.5px] font-semibold text-white uppercase shadow-xs transition-all hover:bg-[var(--accent-chrono-hover)] active:translate-y-[0.5px] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t.providerModal.saveLive}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
