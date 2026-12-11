import { describe, it, expect, beforeEach } from "vitest";
import { listDeployments, addDeployment, removeDeployment, exportDeployments, saveAgentMnemonic, loadAgentMnemonic } from "./deployments";
import type { StoredVault } from "./types";

const dep = (id: string): StoredVault => ({
  id, createdAt: "2026-01-01T00:00:00Z", network: "preprod",
  vaultAddress: "addr_test1v" + id, policyId: "pol" + id, ownerAddress: "o", createTxs: [],
  deployment: {} as StoredVault["deployment"],
});

beforeEach(() => localStorage.clear());

describe("deployments store", () => {
  it("starts empty", () => expect(listDeployments()).toEqual([]));
  it("persists added deployments across reads", () => {
    addDeployment(dep("1")); addDeployment(dep("2"));
    expect(listDeployments().map((d) => d.id)).toEqual(["1", "2"]);
  });
  it("replaces a deployment with the same id", () => {
    addDeployment(dep("1")); addDeployment({ ...dep("1"), policyId: "new" });
    expect(listDeployments()).toHaveLength(1);
    expect(listDeployments()[0].policyId).toBe("new");
  });
  it("removes by id", () => {
    addDeployment(dep("1")); addDeployment(dep("2")); removeDeployment("1");
    expect(listDeployments().map((d) => d.id)).toEqual(["2"]);
  });
  it("exports JSON that parses back to the list", () => {
    addDeployment(dep("1"));
    expect(JSON.parse(exportDeployments())).toEqual([dep("1")]);
  });
  it("tolerates corrupt storage", () => {
    localStorage.setItem("agentvault.deployments", "{nope");
    expect(listDeployments()).toEqual([]);
  });

  it("keeps agent keys out of the export and round-trips them", () => {
    saveAgentMnemonic("addr_a", ["w1", "w2"]);
    addDeployment(dep("1"));
    expect(loadAgentMnemonic("addr_a")).toEqual(["w1", "w2"]);
    expect(loadAgentMnemonic("other")).toBeNull();
    expect(exportDeployments()).not.toContain("w1");
  });
});
