import { deriveVault, keyHashOf, readVaultState, type VaultDeployment, type VaultProvider } from "../vault.js";

// Verify a visitor's vault against the chain before the server binds it to a
// session. The browser is not trusted: the deployment it sends only locates
// the vault; what decides is the chain state.

export type BindCheck = { ok: true; deployment: VaultDeployment } | { ok: false; message: string };

const isRef = (v: unknown): boolean =>
  typeof v === "object" && v !== null && typeof (v as any).txHash === "string" && Number.isInteger((v as any).outputIndex);

/** Shape check of an untrusted deployment (the rest is checked by deriving and reading the vault). */
export function parseDeployment(raw: unknown): VaultDeployment | null {
  const d = raw as Partial<VaultDeployment> | null;
  if (!d || typeof d !== "object") return null;
  const p = d.policy as Partial<VaultDeployment["policy"]> | undefined;
  if (
    !isRef(d.settingsSeed) || !isRef(d.walletSeed) ||
    typeof d.ownerKeyHash !== "string" || typeof d.agentAddress !== "string" || typeof d.treasuryAddress !== "string" ||
    (d.networkId !== 0 && d.networkId !== 1) || typeof d.applyDelay !== "number" ||
    !p || !Array.isArray(p.allowedRecipients) || !p.allowedRecipients.every((a) => typeof a === "string") ||
    typeof p.budgetLovelace !== "number" || typeof p.intervalMs !== "number" ||
    typeof p.maxNetworkFee !== "number" || typeof p.feeBps !== "number" || typeof p.maxAccrued !== "number"
  ) {
    return null;
  }
  return d as VaultDeployment;
}

export async function verifyVault(args: {
  provider: VaultProvider;
  /** "preprod" only: the server refuses mainnet. */
  networkId: 0 | 1;
  agentAddress: string;
  supplier: string;
  raw: unknown;
  /** Reads the vault; swapped in tests. */
  readState?: (provider: VaultProvider, d: VaultDeployment) => Promise<{ members: string[] }>;
}): Promise<BindCheck> {
  const fail = (message: string): BindCheck => ({ ok: false, message });
  const deployment = parseDeployment(args.raw);
  if (!deployment) return fail("That does not look like a vault deployment.");
  if (deployment.networkId !== args.networkId) return fail("This vault is on a different network. The agent works on Preprod only.");

  let vault;
  try {
    vault = deriveVault(deployment);
  } catch {
    return fail("That deployment does not describe a valid vault.");
  }
  if (deployment.agentAddress !== args.agentAddress) return fail("This vault names a different agent. Create it with the agent address shown for this session.");

  let members: string[];
  try {
    members = (await (args.readState ?? readVaultState)(args.provider, deployment)).members;
  } catch {
    return fail("The vault was not found on chain yet. Wait for the transactions to confirm and try again.");
  }
  if (!members.includes(keyHashOf(args.agentAddress))) return fail("The vault's signer is not this session's agent key.");
  if (!vault.allowedAddresses.includes(args.supplier)) return fail("The supplier is not on the vault's allow list.");
  return { ok: true, deployment };
}
