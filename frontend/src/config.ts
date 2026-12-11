export const config = {
  network: (import.meta.env.VITE_NETWORK || "preprod") as string,
  blockfrostProjectId: (import.meta.env.VITE_BLOCKFROST_PROJECT_ID || "").trim(),
  koiosUrl: (import.meta.env.VITE_KOIOS_URL || "").trim(),
  treasuryAddress: (import.meta.env.VITE_TREASURY_ADDRESS || "").trim(),
};
