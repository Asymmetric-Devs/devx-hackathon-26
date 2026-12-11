import type { BuiltTx, MeshWallet } from "@meshsdk/core";

import { hasBundledBlueprint } from "./blueprint.js";
import { runDemo } from "./demo.js";
import { parseDemoArgs } from "./demo-plan.js";
import {
  type ChainProvider,
  createProvider,
  createWalletFromEnv,
  DEPLOYMENT_FILE,
  loadDeployment,
  loadEnv,
  resolveNetwork,
  saveDeployment,
  topupOnDevnet,
  type VaultEnv,
  waitForTx,
  waitUntil,
} from "./node.js";
import {
  buildAgentPay,
  buildApplyRevoke,
  buildClose,
  buildDeposit,
  buildRevokeAgent,
  createVault,
  deriveVault,
  publishReferenceScripts,
  readVaultState,
  waitForVaultUtxo,
  type VaultDeployment,
  type VaultPolicy,
  validatePolicy,
  type VaultTxInput,
} from "./vault.js";

// Runnable entry point for `just dev` / `npm start` and the vault commands.
// The owner signs with MNEMONIC, the agent with AGENT_MNEMONIC (.env.example).
// The blueprint is bundled from ../blueprint/plutus.json before this runs (the
// npm "pre" hooks call scripts/bundle-blueprint.mjs).
//
//   npm start                                   # status
//   npx tsx src/cli.ts vault-create [key=value ...]
//   npx tsx src/cli.ts vault-deposit <lovelace>
//   npx tsx src/cli.ts agent-pay <address> <lovelace>
//   npx tsx src/cli.ts agent-demo [steps=4] [interval=30000] [attack-at=3] [--overspend]
//   npx tsx src/cli.ts vault-publish-refs
//   npx tsx src/cli.ts vault-status
//   npx tsx src/cli.ts vault-revoke
//   npx tsx src/cli.ts vault-close

const ADA = 1_000_000;

type Ctx = {
  env: VaultEnv;
  provider: ChainProvider;
  input: VaultTxInput;
  wallet: MeshWallet;
  address: string;
};

function requireEnv(): VaultEnv {
  if (!hasBundledBlueprint()) {
    throw new Error(
      "No blueprint bundled. Build on-chain first: just -f ../on-chain/Justfile build",
    );
  }
  const env = loadEnv();
  if (!env.ok) {
    throw new Error(
      `Missing required configuration: ${env.missing.join(", ")}. See .env.example.`,
    );
  }
  return env.env;
}

/** One provider shared by the owner and agent wallets and the builders. */
async function connect(role: "owner" | "agent"): Promise<Ctx> {
  const env = requireEnv();
  const provider = createProvider(env.provider);
  const { wallet } = await createWalletFromEnv(env, role, provider);
  const address = await wallet.getChangeAddress();
  const input: VaultTxInput = {
    provider,
    wallet,
    network: await resolveNetwork(env, provider),
  };
  return { env, provider, input, wallet, address };
}

function requireDeployment(): VaultDeployment {
  const deployment = loadDeployment();
  if (deployment === null) {
    throw new Error(
      `No vault (${DEPLOYMENT_FILE} missing). Create one first: just vault-create`,
    );
  }
  return deployment;
}

/**
 * Sign, submit and wait for confirmation. `watch` is the address that must
 * list the tx's outputs: the signer's by default; an agent payment creates no
 * output for the agent, so it watches the vault instead.
 */
async function signAndWait(ctx: Ctx, built: BuiltTx, watch = ctx.address): Promise<string> {
  await built.sign();
  await built.submit();
  await waitForTx(ctx.provider, built.txHash, watch);
  return built.txHash;
}

/** On a local devnet, top the wallet up from the faucet (ADA). No-op elsewhere. */
async function fundOnDevnet(ctx: Ctx, ada = "10000"): Promise<void> {
  if (await topupOnDevnet(ctx.provider, ctx.address, ada)) {
    console.log(`Funded ${ctx.address.slice(0, 20)}… from the devnet faucet.`);
  }
}

function parseArgs(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const arg of args) {
    const i = arg.indexOf("=");
    if (i <= 0) throw new Error(`Expected key=value, got "${arg}"`);
    out[arg.slice(0, i)] = arg.slice(i + 1);
  }
  return out;
}

const lovelace = (value: string, what: string): number => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`${what} must be a positive integer`);
  return n;
};

async function printStatus(): Promise<void> {
  if (!hasBundledBlueprint()) {
    console.log("No blueprint bundled.");
    console.log("Build the on-chain component first:  just -f ../on-chain/Justfile build");
    return;
  }
  console.log("Blueprint bundled.");
  const env = loadEnv();
  if (!env.ok) {
    console.log("To reach a chain, set the following (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
    return;
  }
  if (loadDeployment() === null) {
    console.log("Environment ready. No vault yet; create one with:  just vault-create");
    return;
  }
  await vaultStatus();
}

async function vaultCreate(args: string[]): Promise<void> {
  const opts = parseArgs(args);
  const owner = await connect("owner");
  const agent = await connect("agent");

  const policy: VaultPolicy = {
    budgetLovelace: lovelace(opts.budget ?? String(50 * ADA), "budget"),
    intervalMs: lovelace(opts.interval ?? String(24 * 3600 * 1000), "interval"),
    allowedRecipients: (opts.recipients ?? "").split(",").filter(Boolean),
    maxNetworkFee: lovelace(opts["max-fee"] ?? String(2 * ADA), "max-fee"),
    feeBps: lovelace(opts["fee-bps"] ?? "50", "fee-bps"),
    maxAccrued: lovelace(opts["max-accrued"] ?? String(3 * ADA), "max-accrued"),
  };
  const fundLovelace = lovelace(opts.fund ?? String(100 * ADA), "fund");
  // fail before any funding or transaction if the policy is unusable
  validatePolicy(policy, agent.address);
  await fundOnDevnet(owner);
  await fundOnDevnet(agent, "100");

  const deployment = await createVault(
    owner.input,
    {
      agentAddress: agent.address,
      policy,
      treasuryAddress: owner.env.treasuryAddress,
      applyDelay: Number(opts["apply-delay"] ?? "0"),
      fundLovelace,
    },
    async (built, step) => {
      const tx = await signAndWait(owner, built);
      console.log(`  ${step}: ${tx}`);
      return tx;
    },
  );
  saveDeployment(deployment);
  console.log(`Vault created. Publishing its scripts as reference scripts…`);
  const published = await publishRefs(owner, deployment);
  const vault = deriveVault(published);
  console.log(`Vault created and funded with ${fundLovelace / ADA} ADA.`);
  console.log(`  address: ${vault.wallet.address}`);
  console.log(`  saved to ${DEPLOYMENT_FILE}`);
}

async function publishRefs(owner: Ctx, deployment: VaultDeployment): Promise<VaultDeployment> {
  const published = await publishReferenceScripts(owner.input, deployment, async (built, name) => {
    const tx = await signAndWait(owner, built);
    console.log(`  ${name}: ${tx}`);
    return tx;
  });
  saveDeployment(published);
  return published;
}

/** Publish reference scripts for an existing vault (the owner pays; the min-ADA stays locked). */
async function vaultPublishRefs(): Promise<void> {
  const owner = await connect("owner");
  const deployment = requireDeployment();
  if (deployment.referenceScripts) {
    console.log("This vault already has reference scripts; nothing to do.");
    return;
  }
  await publishRefs(owner, deployment);
  console.log(`Reference scripts published; saved to ${DEPLOYMENT_FILE}`);
}

async function vaultDeposit(amount: string): Promise<void> {
  const ctx = await connect("owner");
  const deployment = requireDeployment();
  const built = await buildDeposit(ctx.input, deployment, lovelace(amount, "lovelace"));
  const tx = await signAndWait(ctx, built);
  await waitForVaultUtxo(ctx.provider, deployment, tx);
  console.log(`Deposited. tx: ${tx}`);
}

async function agentPay(recipient: string, amount: string): Promise<void> {
  const ctx = await connect("agent");
  const deployment = requireDeployment();
  const { built, settled, nextState } = await buildAgentPay(
    ctx.input,
    deployment,
    recipient,
    lovelace(amount, "lovelace"),
  );
  const tx = await signAndWait(ctx, built, deriveVault(deployment).wallet.address);
  await waitForVaultUtxo(ctx.provider, deployment, tx);
  console.log(`Paid ${amount} lovelace to ${recipient}. tx: ${tx}`);
  if (settled > 0n) console.log(`  settled ${settled} lovelace of protocol fee to the treasury`);
  console.log(`  accrued fee now ${nextState.accrued} lovelace`);
}

/** The demo agent: honest purchases plus one simulated compromise (agent key only). */
async function agentDemo(args: string[]): Promise<void> {
  const options = parseDemoArgs(args);
  const ctx = await connect("agent");
  const deployment = requireDeployment();
  const { MeshWallet } = await import("@meshsdk/core");
  // a fresh, never-funded address for the "attacker"
  const attacker = new MeshWallet({
    networkId: ctx.env.networkId,
    fetcher: ctx.provider,
    submitter: ctx.provider,
    key: { type: "mnemonic", words: MeshWallet.brew() as string[] },
  });
  await attacker.init();
  await runDemo(options, {
    input: ctx.input,
    provider: ctx.provider,
    deployment,
    explorerNetwork: ctx.env.provider.kind === "yaci" ? undefined : ctx.env.network,
    attackerAddress: await attacker.getChangeAddress(),
  });
}

async function vaultStatus(): Promise<void> {
  const deployment = requireDeployment();
  const env = requireEnv();
  const provider = createProvider(env.provider);
  const vault = deriveVault(deployment);
  const s = await readVaultState(provider, deployment);
  console.log(`Vault ${vault.wallet.address}`);
  console.log(`  balance:        ${s.balance} lovelace`);
  console.log(
    `  period budget:  spent ${s.periodSpent} / ${deployment.policy.budgetLovelace} ` +
      `(remaining ${s.periodRemaining}), period ends ${new Date(s.periodEnd).toISOString()}`,
  );
  console.log(`  accrued fee:    ${s.accrued} lovelace (settles above ${deployment.policy.maxAccrued})`);
  console.log(`  members:        ${s.members.join(", ")}${s.agentActive ? " (agent active)" : " (agent revoked)"}`);
  if (s.pending) {
    console.log(`  pending change: members ${s.pending.members.join(", ")} after ${new Date(s.pending.applyAfter).toISOString()}`);
  }
}

async function vaultRevoke(): Promise<void> {
  const ctx = await connect("owner");
  const deployment = requireDeployment();
  const proposal = await buildRevokeAgent(ctx.input, deployment);
  console.log(`Proposed revocation. tx: ${await signAndWait(ctx, proposal.built)}`);
  console.log(`Waiting until ${new Date(proposal.applyAfter).toISOString()} to apply it…`);
  await waitUntil(ctx.provider, proposal.applyAfter);
  const apply = await buildApplyRevoke(ctx.input, deployment);
  console.log(`Applied: the owner is now the only signer. tx: ${await signAndWait(ctx, apply)}`);
}

async function vaultClose(): Promise<void> {
  const ctx = await connect("owner");
  const built = await buildClose(ctx.input, requireDeployment());
  console.log(`Vault closed; funds returned to the owner. tx: ${await signAndWait(ctx, built)}`);
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);

  switch (command) {
    case undefined:
    case "status":
      await printStatus();
      break;
    case "vault-create":
      await vaultCreate(args);
      break;
    case "vault-deposit":
      if (args.length < 1) throw new Error("usage: vault-deposit <lovelace>");
      await vaultDeposit(args[0]!);
      break;
    case "agent-pay":
      if (args.length < 2) throw new Error("usage: agent-pay <address> <lovelace>");
      await agentPay(args[0]!, args[1]!);
      break;
    case "agent-demo":
      await agentDemo(args);
      break;
    case "vault-publish-refs":
      await vaultPublishRefs();
      break;
    case "vault-status":
      await vaultStatus();
      break;
    case "vault-revoke":
      await vaultRevoke();
      break;
    case "vault-close":
      await vaultClose();
      break;
    default:
      throw new Error(
        `Unknown command "${command}". Use: status | vault-create | vault-deposit | ` +
          "agent-pay | agent-demo | vault-publish-refs | vault-status | vault-revoke | vault-close",
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
