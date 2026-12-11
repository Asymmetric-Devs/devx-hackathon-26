import type { VaultDeployment } from "./types";

const KEY = "agentvault.deployments";

export function listDeployments(): VaultDeployment[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function save(list: VaultDeployment[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function addDeployment(d: VaultDeployment): void {
  save([...listDeployments().filter((x) => x.id !== d.id), d]);
}

export function removeDeployment(id: string): void {
  save(listDeployments().filter((x) => x.id !== id));
}

export function exportDeployments(): string {
  return JSON.stringify(listDeployments(), null, 2);
}
