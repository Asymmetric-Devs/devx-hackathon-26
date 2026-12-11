import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";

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
  const [draft, setDraft] = useState<ProviderSettingsConfig>(config);

  if (!open) return null;

  const canConnectLive =
    draft.settingsPolicyId.trim().length === 56 &&
    draft.settingsAddress.trim().startsWith("addr") &&
    (draft.providerType === "yaci"
      ? draft.indexerUrl.trim().length > 0
      : draft.providerKey.trim().length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="provider-modal-title"
        className="w-full max-w-lg rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[var(--accent-cobalt)]" />
            <h2
              id="provider-modal-title"
              className="text-[15px] font-semibold text-[var(--ink-primary)]"
            >
              Cardano Network & Provider Key
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-[13px]">
          <p className="text-[var(--ink-secondary)]">
            Provide an external Preprod provider key (Demeter, Blockfrost, or
            Koios) or point to a local Yaci DevKit indexer. Values can also be
            set via <code className="font-mono-tabular">frontend/.env.local</code>.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                Provider
              </span>
              <select
                value={draft.providerType}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    providerType: e.target.value as ProviderType,
                  })
                }
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[13px]"
              >
                <option value="demeter">Demeter (Blockfrost API)</option>
                <option value="blockfrost">Blockfrost</option>
                <option value="koios">Koios</option>
                <option value="yaci">Local Yaci DevKit</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                Network
              </span>
              <select
                value={draft.network}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    network: e.target.value as CardanoNetworkName,
                  })
                }
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[13px]"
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
                Local Indexer URL
              </span>
              <input
                type="text"
                value={draft.indexerUrl}
                onChange={(e) =>
                  setDraft({ ...draft, indexerUrl: e.target.value })
                }
                placeholder="http://localhost:8080/api/v1/"
                className="font-mono-tabular w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[12.5px]"
              />
            </label>
          ) : (
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                Provider API Key
              </span>
              <input
                type="password"
                value={draft.providerKey}
                onChange={(e) =>
                  setDraft({ ...draft, providerKey: e.target.value })
                }
                placeholder="Paste Demeter, Blockfrost, or Koios key"
                className="font-mono-tabular w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[12.5px]"
              />
            </label>
          )}

          <div className="border-t border-[var(--border-hairline)] pt-3">
            <div className="mb-2 text-[12px] font-semibold text-[var(--ink-primary)]">
              Deployed Settings Reference
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  Settings Policy ID (56 hex chars)
                </span>
                <input
                  type="text"
                  value={draft.settingsPolicyId}
                  onChange={(e) =>
                    setDraft({ ...draft, settingsPolicyId: e.target.value })
                  }
                  placeholder="Populated after Preprod deployment"
                  className="font-mono-tabular w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[12px]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  Settings Script Address
                </span>
                <input
                  type="text"
                  value={draft.settingsAddress}
                  onChange={(e) =>
                    setDraft({ ...draft, settingsAddress: e.target.value })
                  }
                  placeholder="addr_test1w..."
                  className="font-mono-tabular w-full rounded-md border border-[var(--border-hairline)] px-3 py-2 text-[12px]"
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
              className="rounded-md border border-[var(--border-hairline)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Save only
            </button>
            <button
              type="button"
              disabled={!canConnectLive}
              onClick={() => {
                onSave(draft, true);
                onClose();
              }}
              className="rounded-md bg-[var(--accent-cobalt)] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[var(--accent-cobalt-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save and switch to Live
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
