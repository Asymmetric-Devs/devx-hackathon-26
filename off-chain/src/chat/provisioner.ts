import { MeshTxBuilder, MeshWallet } from "@meshsdk/core";

import { type ChainProvider, waitForTx } from "../node.js";
import { explainRejection } from "../reasons.js";
import {
  buildClose,
  createVault,
  deriveVault,
  type VaultPolicy,
  type VaultTxInput,
  type VaultDeployment,
} from "../vault.js";
import type { Session, Visitor } from "./visitors.js";
import { Mutex } from "./limits.js";
import { createVaultOps } from "./ops.js";
import type { VaultOps } from "./tools.js";

// The sponsor (the owner MNEMONIC, testnet only) creates, owns and closes every
// visitor vault. Creations and closes share one mutex: they all spend the
// sponsor's UTxOs.

const ADA = 1_000_000;

export type SponsorConfig = {
  supplierAddress: string;
  treasuryAddress: string;
  budgetLovelace: number;
  intervalMs: number;
  maxNetworkFee: number;
  feeBps: number;
  maxAccrued: number;
  fundLovelace: number;
  agentFloatLovelace: number;
  applyDelay: number;
};

export const DEFAULT_SPONSOR_CONFIG = (supplierAddress: string, treasuryAddress: string): SponsorConfig => ({
  supplierAddress,
  treasuryAddress,
  budgetLovelace: 20 * ADA,
  intervalMs: 24 * 3600 * 1000,
  maxNetworkFee: 2 * ADA,
  feeBps: 25,
  maxAccrued: 2 * ADA,
  fundLovelace: 25 * ADA,
  agentFloatLovelace: 6 * ADA,
  applyDelay: 60_000,
});

export type Provisioner = {
  create(): Promise<Visitor>;
  close(session: Session): Promise<void>;
};

export function createProvisioner(args: {
  provider: ChainProvider;
  sponsor: { input: VaultTxInput; address: string };
  networkId: 0 | 1;
  explorerNetwork?: string;
  config: SponsorConfig;
  mutex: Mutex;
  newAgentWords?: () => string[];
}): Provisioner {
  const { provider, sponsor, config, mutex } = args;
  const agentWallets = new Map<string, Promise<MeshWallet>>();

  const walletOf = (mnemonic: string[]) => {
    const w = new MeshWallet({
      networkId: args.networkId,
      fetcher: provider,
      submitter: provider,
      key: { type: "mnemonic", words: mnemonic },
    });
    return w.init().then(() => w);
  };
  const agentWalletOf = (v: Visitor) => {
    let w = agentWallets.get(v.id);
    if (!w) agentWallets.set(v.id, (w = walletOf(v.agentMnemonic)));
    return w;
  };

  const sign = async (built: { sign(): Promise<unknown>; submit(): Promise<unknown>; txHash: string }) => {
    await built.sign();
    await built.submit();
    await waitForTx(provider, built.txHash, sponsor.address);
    return built.txHash;
  };

  return {
    create: () =>
      mutex.run(async () => {
        const words = args.newAgentWords?.() ?? (MeshWallet.brew() as string[]);
        const agent = await walletOf(words);
        const agentAddress = await agent.getChangeAddress();
        const policy: VaultPolicy = {
          budgetLovelace: config.budgetLovelace,
          intervalMs: config.intervalMs,
          allowedRecipients: [config.supplierAddress],
          maxNetworkFee: config.maxNetworkFee,
          feeBps: config.feeBps,
          maxAccrued: config.maxAccrued,
        };
        const deployment = await createVault(
          sponsor.input,
          {
            agentAddress,
            policy,
            treasuryAddress: config.treasuryAddress,
            applyDelay: config.applyDelay,
            agentFloatLovelace: config.agentFloatLovelace,
            fundLovelace: config.fundLovelace,
          },
          (built) => sign(built),
        );
        return {
          id: `${deployment.walletSeed.txHash}#${deployment.walletSeed.outputIndex}`,
          deployment,
          agentMnemonic: words,
          createdAt: Date.now(),
        };
      }),

    close: (session) =>
      mutex.run(async () => {
        const deployment: VaultDeployment = session.visitor.deployment;
        await sign(await buildClose(sponsor.input, deployment));
        // Best effort: sweep what is left of the agent's float back to the sponsor.
        try {
          const agent = await agentWalletOf(session.visitor);
          const utxos = await agent.getUtxos();
          if (utxos.length > 0) {
            const b = new MeshTxBuilder({ fetcher: provider, submitter: provider });
            const unsigned = await b.changeAddress(sponsor.address).selectUtxosFrom(utxos).complete();
            const signed = await agent.signTx(unsigned);
            const txHash = await provider.submitTx(signed);
            await waitForTx(provider, txHash, sponsor.address);
          }
        } catch {
          // The float is a few ADA of testnet funds; the vault itself is already closed.
        }
        agentWallets.delete(session.visitor.id);
      }),
  };
}

/** Ops of a visitor's vault signing with that visitor's own agent key. */
export function visitorOps(args: {
  provider: ChainProvider;
  network: VaultTxInput["network"];
  networkId: 0 | 1;
  explorerNetwork?: string;
}): (visitor: Visitor) => VaultOps {
  const cache = new Map<string, Promise<VaultOps>>();
  return (visitor) => {
    // Wallets init asynchronously; ops are created lazily on first use.
    let ops = cache.get(visitor.id);
    if (!ops) {
      ops = (async () => {
        const wallet = new MeshWallet({
          networkId: args.networkId,
          fetcher: args.provider,
          submitter: args.provider,
          key: { type: "mnemonic", words: visitor.agentMnemonic },
        });
        await wallet.init();
        return createVaultOps({
          input: { provider: args.provider, wallet, network: args.network },
          provider: args.provider,
          deployment: visitor.deployment,
          explorerNetwork: args.explorerNetwork,
        });
      })();
      cache.set(visitor.id, ops);
    }
    const lazy = ops;
    const base = deriveVault(visitor.deployment);
    return {
      networkId: visitor.deployment.networkId,
      explorerNetwork: args.explorerNetwork,
      status: async () => (await lazy).status(),
      pay: async (to, lovelace, stage) => (await lazy).pay(to, lovelace, stage),
      explain: (error) => {
        // explain is synchronous and wallet-free: derive from the deployment.
        return explainRejection(error, base);
      },
    };
  };
}
