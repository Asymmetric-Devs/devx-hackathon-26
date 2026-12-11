/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CARDANO_NETWORK?: string;
  readonly VITE_PROVIDER_TYPE?: string;
  readonly VITE_PROVIDER_KEY?: string;
  readonly VITE_INDEXER_URL?: string;
  readonly VITE_SETTINGS_POLICY_ID?: string;
  readonly VITE_SETTINGS_TOKEN_NAME?: string;
  readonly VITE_SETTINGS_ADDRESS?: string;
  readonly VITE_STREAM_VAULT_REF_UTXO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
