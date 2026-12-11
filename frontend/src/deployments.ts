import type { StoredVault } from "./types";

const KEY = "agentvault.deployments";
const AGENT_KEY = "agentvault.agentKeys";

export function listDeployments(): StoredVault[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function save(list: StoredVault[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function addDeployment(d: StoredVault): void {
  save([...listDeployments().filter((x) => x.id !== d.id), d]);
}

export function removeDeployment(id: string): void {
  save(listDeployments().filter((x) => x.id !== id));
}

/** Deployments as exported JSON. Agent keys are never included. */
export function exportDeployments(): string {
  return JSON.stringify(listDeployments(), null, 2);
}

// Demo agent: its mnemonic lives in localStorage only, keyed by the agent's
// address (so a key can be generated before the vault id is known).
function agentKeys(): Record<string, string[]> {
  try {
    const v = JSON.parse(localStorage.getItem(AGENT_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function saveAgentMnemonic(agentAddress: string, words: string[]): void {
  localStorage.setItem(AGENT_KEY, JSON.stringify({ ...agentKeys(), [agentAddress]: words }));
}

export function loadAgentMnemonic(agentAddress: string): string[] | null {
  return agentKeys()[agentAddress] ?? null;
}
