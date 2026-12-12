import { getBundledValidators, hasBundledBlueprint } from "./blueprint.js";
import {
  createStreamVaultFromEnv,
  createWalletFromEnv,
  DEPLOYMENT_FILE,
  loadDeployment,
  loadEnv,
  resolveNetwork,
  saveDeployment,
  type StreamEnv,
  topupOnDevnet,
  waitForTx,
  waitUntil,
} from "./node.js";
import { chainTime, launchSettings, settingsRefFor } from "./settings.js";
import { addressToCredential, streamVaultAddress, streamVaultPolicyId } from "./streams.js";

async function printStatus(): Promise<void> {
  if (!hasBundledBlueprint()) {
    console.log("No blueprint bundled.");
    console.log(
      "Build the on-chain component first:  just -f ../on-chain/Justfile build",
    );
    return;
  }

  const { streamVaultMint, payrollGuardWithdraw } = getBundledValidators();
  console.log("Bundled CardanoStream blueprint:");
  console.log(`  stream_vault  (mint/spend): ${streamVaultMint.length} hex chars`);
  console.log(`  payroll_guard (withdraw):   ${payrollGuardWithdraw.length} hex chars`);
  console.log("");

  const env = loadEnv();
  if (!env.ok) {
    console.log("To submit transactions, set the following (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
    return;
  }

  const deployment = loadDeployment();
  if (deployment === null) {
    console.log("Environment ready. No Settings instance yet; launch one with:");
    console.log("  npx tsx src/cli.ts settings-init");
    return;
  }
  const { settings } = await createStreamVaultFromEnv({ env: env.env, deployment });
  try {
    const state = await settings.read();
    console.log(
      `Settings: pause_protocol=${state.current.pauseProtocol}, fee_bps=${state.current.feeBps}, min_fee=${state.current.minFeeLovelace}`,
    );
    if (state.pending) {
      const at = new Date(state.pending.applyAfter).toISOString();
      console.log(`  pending update (apply after ${at})`);
    }
  } catch (err) {
    console.log(err instanceof Error ? err.message : String(err));
  }
}

function requireEnv(): StreamEnv {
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

async function connect() {
  const env = requireEnv();
  const deployment = loadDeployment();
  if (deployment === null) {
    throw new Error(
      `No Settings instance (${DEPLOYMENT_FILE} missing). Launch one first: npx tsx src/cli.ts settings-init`,
    );
  }
  return createStreamVaultFromEnv({ env, deployment });
}

async function settingsInit(applyDelay: number, feeBps: number): Promise<void> {
  const env = requireEnv();
  const { wallet, provider } = await createWalletFromEnv(env);
  const address = await wallet.getChangeAddress();
  if (await topupOnDevnet(provider, address, "10000")) {
    console.log(`Funded ${address.slice(0, 20)}... from the devnet faucet.`);
  }

  const network = await resolveNetwork(env, provider);
  const { built, deployment } = await launchSettings({
    provider,
    wallet,
    network,
    applyDelay,
    params: { feeBps },
  });
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash, address);
  saveDeployment(deployment);
  const ref = settingsRefFor(deployment, env.networkId);
  const vaultPolicy = streamVaultPolicyId(ref);
  const vaultAddr = streamVaultAddress(ref, env.networkId);
  console.log(`Settings launched (fee_bps=${feeBps}, tx=${built.txHash}).`);
  console.log(`  Settings Policy ID:   ${ref.policyId}`);
  console.log(`  Settings Token Name:  ${ref.tokenName}`);
  console.log(`  Settings Address:     ${ref.address}`);
  console.log(`  stream_vault Policy:  ${vaultPolicy}`);
  console.log(`  stream_vault Address: ${vaultAddr}`);
}

async function setPaused(paused: boolean): Promise<void> {
  const { settings, provider, wallet } = await connect();
  const address = await wallet.getChangeAddress();
  const state = await settings.read();
  if (state.current.pauseProtocol === paused && state.pending === null) {
    console.log(`Already pause_protocol = ${paused}.`);
    return;
  }
  let applyAfter: number;
  if (state.pending?.params.pauseProtocol === paused) {
    applyAfter = state.pending.applyAfter;
  } else {
    const proposal = await settings.proposePaused(paused);
    await proposal.built.sign();
    await proposal.built.submit();
    await waitForTx(provider, proposal.built.txHash, address);
    applyAfter = proposal.applyAfter;
  }
  await waitUntil(provider, applyAfter);
  const applyTx = await settings.apply();
  await applyTx.sign();
  await applyTx.submit();
  await waitForTx(provider, applyTx.txHash, address);
  console.log(`Applied pause_protocol = ${paused} (tx=${applyTx.txHash}).`);
}

async function openStream(
  beneficiaryAddr: string,
  lovelaceStr: string,
  durationSecStr: string,
): Promise<void> {
  const { vault, wallet, provider } = await connect();
  const address = await wallet.getChangeAddress();
  await topupOnDevnet(provider, address, "10000");

  const now = await chainTime(provider);
  const durationMs = Number(durationSecStr) * 1000;
  const built = await vault.openStreams([
    {
      employer: addressToCredential(address),
      beneficiary: addressToCredential(beneficiaryAddr),
      vesting: [{ policyId: "", assetName: "", total: BigInt(lovelaceStr) }],
      startTime: now,
      cliffTime: now,
      endTime: now + durationMs,
      recoveryTime: now + durationMs + 60_000,
      cancellable: true,
    },
  ]);
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash, address);
  console.log(`Opened stream (tx=${built.txHash}).`);
}

async function listStreams(): Promise<void> {
  const { vault } = await connect();
  const streams = await vault.fetchActiveStreams();
  console.log(`Active streams: ${streams.length}`);
  for (const s of streams) {
    console.log(
      `  ${s.datum.streamId.slice(0, 16)}... total=${s.datum.vesting[0]?.total ?? 0n} cancellable=${s.datum.cancellable}`,
    );
  }
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case undefined:
    case "status":
      await printStatus();
      break;
    case "settings-init":
      await settingsInit(Number(args[0] ?? "0"), Number(args[1] ?? "40"));
      break;
    case "pause":
      await setPaused(true);
      break;
    case "unpause":
      await setPaused(false);
      break;
    case "open":
      if (args.length < 3) {
        throw new Error("usage: open <beneficiaryAddress> <lovelace> <durationSec>");
      }
      await openStream(args[0]!, args[1]!, args[2]!);
      break;
    case "list":
      await listStreams();
      break;
    default:
      throw new Error(
        `Unknown command "${command}". Use: status | settings-init | pause | unpause | open | list`,
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
