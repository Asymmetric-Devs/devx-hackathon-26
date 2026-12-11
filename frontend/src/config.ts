export const config = {
  network: (import.meta.env.VITE_NETWORK || "preprod") as string,
  blockfrostProjectId: (import.meta.env.VITE_BLOCKFROST_PROJECT_ID || "").trim(),
  koiosUrl: (import.meta.env.VITE_KOIOS_URL || "").trim(),
  treasuryAddress: (import.meta.env.VITE_TREASURY_ADDRESS || "").trim(),
};

/** Base URL of the AI agent chat server (`just agent-server`); blank disables the panel. */
export const agentChatUrl = (import.meta.env.VITE_AGENT_CHAT_URL || "").trim().replace(/\/+$/, "");
