import { BlockfrostProvider, KoiosProvider } from "@meshsdk/core";
import { config } from "./config";

export type ProviderResult =
  | { ok: true; kind: "blockfrost" | "koios"; provider: BlockfrostProvider | KoiosProvider }
  | { ok: false; error: string };

export function buildProvider(c: Pick<typeof config, "blockfrostProjectId" | "koiosUrl"> = config): ProviderResult {
  if (c.blockfrostProjectId) return { ok: true, kind: "blockfrost", provider: new BlockfrostProvider(c.blockfrostProjectId) };
  if (c.koiosUrl) return { ok: true, kind: "koios", provider: new KoiosProvider(c.koiosUrl) };
  return {
    ok: false,
    error: "No provider configured. Set VITE_BLOCKFROST_PROJECT_ID (Preprod key) or VITE_KOIOS_URL in frontend/.env and restart.",
  };
}
