import { useCallback, useState } from "react";
import { BrowserWallet } from "@meshsdk/core";

export const PREPROD_NETWORK_ID = 0;

export interface ConnectedWallet {
  name: string;
  wallet: BrowserWallet;
  address: string;
  adaBalance: string;
  networkOk: boolean;
}

export function installedWallets() {
  return BrowserWallet.getInstalledWallets();
}

export function useWallet() {
  const [connected, setConnected] = useState<ConnectedWallet | null>(null);
  const [error, setError] = useState<string | null>(null);

  const connect = useCallback(async (name: string) => {
    setError(null);
    try {
      const wallet = await BrowserWallet.enable(name);
      const [networkId, address, balance] = await Promise.all([
        wallet.getNetworkId(),
        wallet.getChangeAddress(),
        wallet.getBalance(),
      ]);
      const lovelace = BigInt(balance.find((a) => a.unit === "lovelace")?.quantity ?? "0");
      setConnected({
        name,
        wallet,
        address,
        adaBalance: (Number(lovelace) / 1e6).toFixed(2),
        networkOk: networkId === PREPROD_NETWORK_ID,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const disconnect = useCallback(() => setConnected(null), []);
  return { connected, error, connect, disconnect };
}
