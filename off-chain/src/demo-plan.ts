// Pure helpers of the demo agent: the schedule of steps, the random purchase
// size, and number/link formatting. No chain access, so they are unit-tested.

export const ADA = 1_000_000;

export type DemoStep = "buy" | "attack" | "overspend";

export type DemoOptions = {
  /** Number of iterations (default 4). */
  steps: number;
  /** Pause between iterations in ms (default 30 000). */
  intervalMs: number;
  /** 1-based iteration that simulates a compromised agent (default 3; 0 = never). */
  attackAt: number;
  /** Also try to exceed the budget, on the iteration after the attack. */
  overspend: boolean;
};

export const DEFAULT_DEMO: DemoOptions = {
  steps: 4,
  intervalMs: 30_000,
  attackAt: 3,
  overspend: false,
};

/** What the agent does at each iteration. The attack step also buys nothing. */
export function planDemo(options: DemoOptions): DemoStep[] {
  const plan: DemoStep[] = [];
  for (let i = 1; i <= options.steps; i++) {
    if (options.attackAt > 0 && i === options.attackAt) plan.push("attack");
    else if (options.overspend && options.attackAt > 0 && i === options.attackAt + 1) plan.push("overspend");
    else plan.push("buy");
  }
  return plan;
}

/** key=value arguments (steps, interval, attack-at, overspend) over the defaults. */
export function parseDemoArgs(args: string[]): DemoOptions {
  const out: DemoOptions = { ...DEFAULT_DEMO };
  const nat = (key: string, value: string, min: number) => {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < min) throw new Error(`${key} must be an integer >= ${min}`);
    return n;
  };
  for (const arg of args) {
    if (arg === "--overspend" || arg === "overspend") {
      out.overspend = true;
      continue;
    }
    const i = arg.indexOf("=");
    if (i <= 0) throw new Error(`Expected key=value or --overspend, got "${arg}"`);
    const key = arg.slice(0, i);
    const value = arg.slice(i + 1);
    if (key === "steps") out.steps = nat(key, value, 1);
    else if (key === "interval") out.intervalMs = nat(key, value, 0);
    else if (key === "attack-at") out.attackAt = nat(key, value, 0);
    else if (key === "overspend") out.overspend = value === "true" || value === "1";
    else throw new Error(`Unknown option "${key}". Use: steps | interval | attack-at | overspend`);
  }
  return out;
}

/** A purchase of 1-3 ADA (whole-ADA steps of 0.5), from a [0,1) random source. */
export function randomPurchase(random: () => number = Math.random): number {
  return (2 + Math.floor(random() * 5)) * (ADA / 2);
}

export function formatAda(lovelace: number | bigint): string {
  const n = Number(lovelace) / ADA;
  return `${n.toFixed(n % 1 === 0 ? 0 : 2)} ADA`;
}

/** A Cardanoscan link on the public networks, else undefined (devnet). */
export function explorerTxUrl(network: string, txHash: string): string | undefined {
  if (network === "mainnet") return `https://cardanoscan.io/transaction/${txHash}`;
  if (network === "preprod" || network === "preview") {
    return `https://${network}.cardanoscan.io/transaction/${txHash}`;
  }
  return undefined;
}
