import { pubKeyAddress, serializeAddressObj, serializeData, type UTxO } from "@meshsdk/core";
import {
  settingsDatumToData,
  walletConfigToData,
  walletDatumToData,
} from "@contracts-library/meshjs";
import { describe, expect, it } from "vitest";

import {
  agentPayParts,
  closeVaultParts,
  computeCharge,
  decodeSettingsDatum,
  decodeVaultDatum,
  DEFAULT_TREASURY_ADDRESS,
  deriveVault,
  depositParts,
  INITIAL_VAULT_STATE,
  launchSettingsParts,
  mintVaultParts,
  needsSettlement,
  nextAccrued,
  nextPeriodState,
  periodEnd,
  proposeRevokeParts,
  referenceScriptsAddress,
  waitForVaultUtxo,
  settlementAmount,
  validatePolicy,
  vaultWalletDatum,
  type VaultDeployment,
} from "./vault.js";

// Offline: derivation, datum encoding, fee math and the shape of the parts are
// all pure. The devnet end-to-end test lives elsewhere.

const hash = (c: string) => c.repeat(56);
// Distinct valid preprod addresses from key hashes.
const addr = (c: string) => serializeAddressObj(pubKeyAddress(hash(c), undefined, false), 0);

const OWNER = hash("a");
const AGENT_ADDR = addr("b");
const SHOP = addr("c");
const DEPLOYMENT: VaultDeployment = {
  settingsSeed: { txHash: "00".repeat(32), outputIndex: 0 },
  walletSeed: { txHash: "11".repeat(32), outputIndex: 1 },
  ownerKeyHash: OWNER,
  agentAddress: AGENT_ADDR,
  policy: {
    budgetLovelace: 50_000_000,
    intervalMs: 86_400_000,
    allowedRecipients: [SHOP],
    maxNetworkFee: 2_000_000,
    feeBps: 100,
    maxAccrued: 3_000_000,
  },
  treasuryAddress: DEFAULT_TREASURY_ADDRESS,
  networkId: 0,
  applyDelay: 0,
};

const utxo = (txHash: string, lovelace: bigint, address: string, extra: Partial<UTxO["output"]> = {}): UTxO => ({
  input: { txHash, outputIndex: 0 },
  output: { address, amount: [{ unit: "lovelace", quantity: lovelace.toString() }], ...extra },
});

describe("fee helpers", () => {
  it("rounds the charge up", () => {
    expect(computeCharge(0n, 100)).toBe(0n);
    expect(computeCharge(1n, 1)).toBe(1n); // ceil(0.0001)
    expect(computeCharge(10_000n, 1)).toBe(1n);
    expect(computeCharge(10_001n, 1)).toBe(2n);
    expect(computeCharge(5_000_000n, 100)).toBe(50_000n);
    expect(computeCharge(5_000_001n, 100)).toBe(50_001n);
  });

  it("computes the next accrued state like the validator", () => {
    expect(nextAccrued({ accrued: 10n, outflow: 1_000_000n, paid: 0n, feeBps: 100 })).toBe(10_010n);
    // base = max(0, outflow - paid)
    expect(nextAccrued({ accrued: 500n, outflow: 500n, paid: 500n, feeBps: 100 })).toBe(0n);
    expect(nextAccrued({ accrued: 0n, outflow: 100n, paid: 200n, feeBps: 100 })).toBe(-200n);
  });

  it("needs settlement exactly when the next state exceeds max_accrued", () => {
    const base = { feeBps: 100, maxAccrued: 3_000n };
    // payout 1_000_000 -> charge 10_000
    expect(needsSettlement({ ...base, accrued: 0n, payout: 100_000n })).toBe(false); // 1_000
    expect(needsSettlement({ ...base, accrued: 2_000n, payout: 100_000n })).toBe(false); // 3_000
    expect(needsSettlement({ ...base, accrued: 2_001n, payout: 100_000n })).toBe(true); // 3_001
  });

  it("settles to exactly zero", () => {
    const args = { accrued: 2_500_000n, payout: 7_000_000n, feeBps: 100 };
    const paid = settlementAmount(args);
    expect(paid).toBe(2_500_000n + 70_000n);
    expect(
      nextAccrued({ accrued: args.accrued, outflow: args.payout + paid, paid, feeBps: 100 }),
    ).toBe(0n);
  });
});

describe("period helpers", () => {
  it("anchors periods on multiples of the interval", () => {
    expect(periodEnd(0, 1000)).toBe(1000);
    expect(periodEnd(999, 1000)).toBe(1000);
    expect(periodEnd(1000, 1000)).toBe(2000);
  });

  it("accumulates in the same period and restarts in a later one", () => {
    expect(nextPeriodState({ period: 2000, accSpend: 5 }, 1500, 1000, 3)).toEqual({
      period: 2000,
      accSpend: 8,
    });
    expect(nextPeriodState({ period: 2000, accSpend: 5 }, 2500, 1000, 3)).toEqual({
      period: 3000,
      accSpend: 3,
    });
    expect(nextPeriodState({ period: 0, accSpend: 0 }, 2500, 1000, 3).accSpend).toBe(3);
  });
});

describe("deriveVault", () => {
  const vault = deriveVault(DEPLOYMENT);

  it("is deterministic", () => {
    const again = deriveVault(structuredClone(DEPLOYMENT));
    expect(again.wallet.hash).toBe(vault.wallet.hash);
    expect(again.spenderHashes).toEqual(vault.spenderHashes);
  });

  it("binds every script to the deployment", () => {
    const other = deriveVault({ ...DEPLOYMENT, walletSeed: { ...DEPLOYMENT.walletSeed, outputIndex: 2 } });
    expect(other.wallet.hash).not.toBe(vault.wallet.hash);
    expect(other.spenderHashes.protocolFee).not.toBe(vault.spenderHashes.protocolFee);
    const fee = deriveVault({ ...DEPLOYMENT, policy: { ...DEPLOYMENT.policy, feeBps: 200 } });
    expect(fee.spenderHashes.protocolFee).not.toBe(vault.spenderHashes.protocolFee);
    expect(fee.wallet.hash).toBe(vault.wallet.hash);
  });

  it("has four distinct spenders and a testnet wallet address", () => {
    expect(new Set(Object.values(vault.spenderHashes)).size).toBe(4);
    expect(vault.wallet.address.startsWith("addr_test")).toBe(true);
    expect(vault.wallet.unit).toBe(vault.wallet.hash + "4167656e745661756c74");
  });

  it("always allows the treasury but never the agent's own address", () => {
    expect(vault.allowedAddresses).toContain(DEFAULT_TREASURY_ADDRESS);
    expect(vault.allowedAddresses).not.toContain(AGENT_ADDR);
    expect(vault.allowedAddresses).toContain(SHOP);
    // a policy that names the treasury twice does not duplicate it
    const dup = deriveVault({
      ...DEPLOYMENT,
      policy: { ...DEPLOYMENT.policy, allowedRecipients: [DEFAULT_TREASURY_ADDRESS] },
    });
    expect(dup.allowedAddresses.filter((a) => a === DEFAULT_TREASURY_ADDRESS)).toHaveLength(1);
  });

  it("rejects policies the scripts would refuse", () => {
    const bad = (patch: object) => () => validatePolicy({ ...DEPLOYMENT.policy, ...patch });
    expect(bad({ feeBps: 0 })).toThrow();
    expect(bad({ feeBps: 1001 })).toThrow();
    expect(bad({ maxAccrued: 1_000_000 })).toThrow(/at least/);
    expect(bad({ intervalMs: 0 })).toThrow();
    expect(bad({})).not.toThrow();
  });

  it("rejects an allow list that contains the agent", () => {
    const agent = addr("c");
    const policy = { ...DEPLOYMENT.policy, allowedRecipients: [addr("d"), agent] };
    expect(() => validatePolicy(policy, agent)).toThrow(/agent's own address/);
    expect(() => validatePolicy(policy, addr("e"))).not.toThrow();
    expect(() => deriveVault({ ...DEPLOYMENT, agentAddress: agent, policy })).toThrow(
      /agent's own address/,
    );
  });
});

describe("datums", () => {
  const vault = deriveVault(DEPLOYMENT);

  it("round-trips the spender state", () => {
    const state = { period: 1_700_000_000_000, accSpend: 12_345, accrued: 678 };
    const cbor = serializeData(
      // WalletDatum as Plutus data, via the library's own encoder
      walletDatumToData(vaultWalletDatum(vault, state)),
      "Mesh",
    );
    expect(decodeVaultDatum(vault, cbor)).toEqual(state);
  });

  it("refuses a datum of another vault", () => {
    const other = deriveVault({ ...DEPLOYMENT, policy: { ...DEPLOYMENT.policy, feeBps: 7 } });
    const cbor = serializeData(walletDatumToData(vaultWalletDatum(other, INITIAL_VAULT_STATE)), "Mesh");
    expect(() => decodeVaultDatum(vault, cbor)).toThrow(/not this vault/);
  });

  it("round-trips the Settings config and a pending proposal", () => {
    const agent = vault.agentKeyHash;
    const cbor = serializeData(
      settingsDatumToData({
        current: walletConfigToData({ members: [agent], threshold: 1 }),
        next: walletConfigToData({ members: [OWNER], threshold: 1 }),
        nextApply: 1_700_000_000_000,
      }),
      "Mesh",
    );
    expect(decodeSettingsDatum(cbor)).toEqual({
      members: [agent],
      threshold: 1,
      pending: { members: [OWNER], threshold: 1, applyAfter: 1_700_000_000_000 },
    });
    const plain = serializeData(
      settingsDatumToData({ current: walletConfigToData({ members: [agent], threshold: 1 }), next: null, nextApply: null }),
      "Mesh",
    );
    expect(decodeSettingsDatum(plain).pending).toBeNull();
  });
});

type AnyPart = { kind?: string; [k: string]: unknown };
const flat = (parts: unknown): AnyPart[] =>
  (Array.isArray(parts) ? parts.flatMap(flat) : parts ? [parts as AnyPart] : []) as AnyPart[];
const typesOf = (parts: unknown) => flat(parts).map((p) => p.kind);

describe("builders' parts", () => {
  const vault = deriveVault(DEPLOYMENT);
  const walletUtxo = utxo("22".repeat(32), 100_000_000n, vault.wallet.address, {
    plutusData: "d87980",
  });
  const settingsUtxo = utxo("33".repeat(32), 2_000_000n, vault.settings.address);
  const range = { validFrom: 86_400_000 * 3, validUntil: 86_400_000 * 3 + 300_000 };
  const FEE = 400_000;
  const pay = (state = INITIAL_VAULT_STATE, lovelace = 5_000_000, networkFee = FEE) =>
    agentPayParts({
      vault,
      walletUtxo,
      settingsUtxo,
      state,
      recipient: SHOP,
      lovelace,
      networkFee,
      ...range,
    });

  it("mints with four registrations and sends the agent a float", () => {
    const parts = flat(mintVaultParts(vault, utxo("11".repeat(32), 50_000_000n, addr("a"))));
    expect(parts.filter((p) => p.kind === "certificate")).toHaveLength(4);
    expect(parts.filter((p) => p.kind === "mint")).toHaveLength(1);
    expect(parts.some((p) => p.kind === "output" && (p as any).output.address === AGENT_ADDR)).toBe(true);
  });

  it("launches Settings with a mint and a script output", () => {
    const parts = flat(
      launchSettingsParts({
        deployment: { ...DEPLOYMENT },
        agentKeyHash: vault.agentKeyHash,
        seedUtxo: utxo("00".repeat(32), 50_000_000n, addr("a")),
      }),
    );
    expect(parts.some((p) => p.kind === "mint")).toBe(true);
  });

  it("invokes every spender, signs as the agent and bounds the validity range", () => {
    const parts = flat(pay().parts);
    expect(parts.filter((p) => p.kind === "withdrawal")).toHaveLength(4);
    expect(parts.some((p) => p.kind === "guard")).toBe(true);
    expect(typesOf(parts)).toContain("validity");
  });

  it("makes no settlement while the accrued fee stays under the cap", () => {
    const plan = pay(INITIAL_VAULT_STATE, 5_000_000);
    expect(plan.settled).toBe(0n);
    // the network fee is vault outflow: charge = ceil(5_400_000 * 100 / 10_000)
    expect(plan.nextState.accrued).toBe(54_000);
    expect(plan.nextState.accSpend).toBe(5_400_000);
    expect(plan.txSpend).toBe(5_400_000n);
    expect(plan.nextState.period).toBe(86_400_000 * 4);
    const outputs = flat(plan.parts).filter((p) => p.kind === "output");
    expect(outputs.some((p) => (p as any).output.address === DEFAULT_TREASURY_ADDRESS)).toBe(false);
  });

  it("gives the agent no output and the vault continuation pays the fee", () => {
    const plan = pay();
    const outputs = flat(plan.parts).filter((p) => p.kind === "output") as any[];
    expect(outputs.some((p) => p.output.address === AGENT_ADDR)).toBe(false);
    const continuation = outputs.find((p) => p.output.address === vault.wallet.address);
    expect(continuation.output.amount.coin).toBe((100_000_000n - 5_400_000n).toString());
  });

  it("adds a tagged treasury output that settles the fee to zero", () => {
    const plan = pay({ period: 86_400_000 * 4, accSpend: 1_000_000, accrued: 2_990_000 }, 5_000_000);
    expect(plan.settled).toBe(2_990_000n + 54_000n);
    expect(plan.nextState.accrued).toBe(0);
    expect(plan.txSpend).toBe(5_000_000n + 400_000n + plan.settled);
    expect(plan.nextState.accSpend).toBe(1_000_000 + Number(plan.txSpend));
    const treasury = flat(plan.parts).find(
      (p) => p.kind === "output" && (p as any).output.address === DEFAULT_TREASURY_ADDRESS,
    ) as any;
    expect(treasury).toBeDefined();
    // inline datum (not a hash) holding the raw 28 bytes of the wallet hash
    expect(treasury.output.plutus_data).toEqual({
      type: "DATA",
      value: { type: "CBOR", hex: "581c" + vault.wallet.hash },
    });
    expect(treasury.output.amount.coin).toBe(plan.settled.toString());
  });

  it("restarts the period accumulator in a later period", () => {
    const plan = pay({ period: 86_400_000, accSpend: 49_000_000, accrued: 0 });
    expect(plan.nextState.accSpend).toBe(5_400_000);
  });

  it("refuses a payment the vault cannot cover", () => {
    expect(() => pay(INITIAL_VAULT_STATE, 200_000_000)).toThrow(/does not hold enough/);
  });

  it("deposits, proposes the revocation and closes", () => {
    expect(typesOf(depositParts(vault, walletUtxo, INITIAL_VAULT_STATE, 5_000_000))).toContain("spend");
    const propose = flat(
      proposeRevokeParts({
        vault,
        settingsUtxo,
        settings: { members: [vault.agentKeyHash], threshold: 1, pending: null },
        validFrom: 1_000_000,
      }),
    );
    expect(propose.some((p) => p.kind === "spend")).toBe(true);
    const close = flat(closeVaultParts(vault, walletUtxo));
    expect(close.filter((p) => p.kind === "certificate")).toHaveLength(4);
    expect(close.some((p) => p.kind === "mint")).toBe(true);
  });
});

describe("reference scripts", () => {
  const REFS = Object.fromEntries(
    ["wallet", "periodLimit", "allowList", "feeCap", "protocolFee"].map((n, i) => [
      n,
      { txHash: String(i + 1).repeat(64), outputIndex: 0 },
    ]),
  ) as NonNullable<VaultDeployment["referenceScripts"]>;
  const plain = deriveVault(DEPLOYMENT);
  const withRefs = deriveVault({ ...DEPLOYMENT, referenceScripts: REFS });
  const walletUtxo = utxo("22".repeat(32), 100_000_000n, plain.wallet.address, { plutusData: "d87980" });
  const settingsUtxo = utxo("33".repeat(32), 2_000_000n, plain.settings.address);
  const sourcesOf = (parts: unknown) => {
    const out: string[] = [];
    const walk = (n: unknown) => {
      if (Array.isArray(n)) n.forEach(walk);
      else if (n && typeof n === "object") {
        const o = n as Record<string, unknown>;
        if (o.type === "attached" || o.type === "reference") out.push(o.type as string);
        else Object.values(o).forEach(walk);
      }
    };
    walk(parts);
    return out;
  };

  it("does not change any script hash", () => {
    expect(withRefs.wallet.hash).toBe(plain.wallet.hash);
    expect(withRefs.spenderHashes).toEqual(plain.spenderHashes);
    expect(withRefs.settings.hash).toBe(plain.settings.hash);
  });

  it("publishes to a script address only the owner can spend", () => {
    const address = referenceScriptsAddress(OWNER, 0);
    expect(address).toMatch(/^addr_test1w/); // script payment credential, no stake part
    expect(address).not.toBe(referenceScriptsAddress(hash("d"), 0));
    expect(address).not.toBe(plain.wallet.address);
  });

  it("points the wallet and the four spenders at reference UTxOs in agent pay", () => {
    const args = {
      walletUtxo, settingsUtxo, state: INITIAL_VAULT_STATE, recipient: SHOP, lovelace: 5_000_000,
      networkFee: 400_000, validFrom: 86_400_000 * 3, validUntil: 86_400_000 * 3 + 300_000,
    };
    expect(sourcesOf(agentPayParts({ vault: plain, ...args }).parts)).toEqual(Array(5).fill("attached"));
    expect(sourcesOf(agentPayParts({ vault: withRefs, ...args }).parts)).toEqual(Array(5).fill("reference"));
  });

  it("uses them to deposit; close carries scripts inline and spends the refs back", () => {
    expect(sourcesOf(depositParts(withRefs, walletUtxo, INITIAL_VAULT_STATE, 5_000_000))).toEqual(["reference"]);
    const refUtxos = Object.values(REFS).map((r) =>
      utxo(r.txHash, 20_000_000n, referenceScriptsAddress(OWNER, 0)),
    );
    const close = flat(closeVaultParts(withRefs, walletUtxo, refUtxos));
    expect(sourcesOf(close)).not.toContain("reference");
    // wallet spend + five reference-script outputs
    expect(close.filter((p) => p.kind === "spend")).toHaveLength(6);
  });
});

describe("waitForVaultUtxo", () => {
  const vault = deriveVault(DEPLOYMENT);
  const fetcherShowing = (txHashes: string[]) => {
    let calls = 0;
    return {
      calls: () => calls,
      fetchAddressUTxOs: async () => {
        const txHash = txHashes[Math.min(calls++, txHashes.length - 1)]!;
        return [utxo(txHash, 5_000_000n, vault.wallet.address, { plutusData: "d87980" })];
      },
    } as any;
  };

  it("polls until the vault UTxO is the output of the transaction", async () => {
    const f = fetcherShowing(["aa".repeat(32), "aa".repeat(32), "bb".repeat(32)]);
    const found = await waitForVaultUtxo(f, DEPLOYMENT, "bb".repeat(32), { intervalMs: 1 });
    expect(found.input.txHash).toBe("bb".repeat(32));
    expect(f.calls()).toBe(3);
  });

  it("times out when it never shows", async () => {
    await expect(
      waitForVaultUtxo(fetcherShowing(["aa".repeat(32)]), DEPLOYMENT, "bb".repeat(32), {
        intervalMs: 1,
        timeoutMs: 20,
      }),
    ).rejects.toThrow(/did not show up/);
  });
});
