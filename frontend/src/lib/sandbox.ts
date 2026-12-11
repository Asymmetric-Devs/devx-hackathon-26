import {
  computeStreamId,
  type StreamProtocolParams,
} from "devx-hackathon-26-off-chain";

import type {
  LabeledStream,
  ReceiptRecord,
  SandboxTreasurySnapshot,
} from "../types";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export const SANDBOX_VAULT_HASH =
  "ed6b6a244f038f262a3eea09d3fb5efca68f30864d413d5c28436d89";
export const SANDBOX_GUARD_HASH =
  "495ac7dce6d2213b48e0ff94f78429540fe2df0be5abeb3c9be7464a";

export const SANDBOX_EMPLOYER_HASH =
  "a1b2c3d4e5f60718293a4b5c6d7e8f9011223344556677889900aabb";
export const SANDBOX_USER_HASH =
  "bb11223344556677889900aabbccddeeff00112233445566778899aa";

export const INITIAL_PROTOCOL_PARAMS: StreamProtocolParams = {
  pauseProtocol: false,
  feeBps: 40,
  minFeeLovelace: 1_500_000n,
  treasuryCredential: {
    kind: "key",
    hash: "cc3344556677889900aabbccddeeff00112233445566778899001122",
  },
};

export const INITIAL_SANDBOX_TREASURY: SandboxTreasurySnapshot = {
  address: "addr_test1wp9k3x2m8q4r7v5t9n2f6h8j1k4l0p3q5r7s9t2v4w6x8y0z3a5c",
  lovelaceBalance: 42_500_000_000n, // 42,500 ADA
  periodSpentLovelace: 6_450_000_000n, // 6,450 ADA used in current 30d window
  maxSpendPerPeriod: 15_000_000_000n, // 15,000 ADA period cap
  periodIntervalDays: 30,
  multisigThreshold: 2,
  multisigMembers: 3,
  payrollGuardHash: SANDBOX_GUARD_HASH,
  periodLimitHash: "7f4e91a2c3d4b5061728394a5b6c7d8e9f0123456789abcdef012345",
};

export function createInitialSandboxStreams(nowMs: number): LabeledStream[] {
  const s1Seed = { txHash: "11".repeat(32), outputIndex: 0 };
  const s2Seed = { txHash: "22".repeat(32), outputIndex: 1 };
  const s3Seed = { txHash: "33".repeat(32), outputIndex: 0 };
  const s4Seed = { txHash: "44".repeat(32), outputIndex: 2 };
  const s5Seed = { txHash: "55".repeat(32), outputIndex: 0 };

  return [
    {
      label: "Lead Protocol Engineer — Monthly Retainer",
      department: "Core Engineering",
      beneficiaryDisplay: "addr_test1qz8k...9m4r (You)",
      employerDisplay: "Acme Cardano Treasury (2/3)",
      role: "both",
      utxo: {
        input: { txHash: s1Seed.txHash, outputIndex: 0 },
        output: {
          address: `addr_test1w${SANDBOX_VAULT_HASH.slice(0, 48)}`,
          amount: [
            { unit: "lovelace", quantity: "3650000000" }, // 3,650 ADA remaining of 4,500 ADA
            {
              unit: SANDBOX_VAULT_HASH + computeStreamId(s1Seed),
              quantity: "1",
            },
          ],
        },
      },
      datum: {
        streamId: computeStreamId(s1Seed),
        employer: { kind: "key", hash: SANDBOX_EMPLOYER_HASH },
        beneficiary: { kind: "key", hash: SANDBOX_USER_HASH },
        vesting: [{ policyId: "", assetName: "", total: 4_500_000_000n }],
        startTime: nowMs - 11 * DAY_MS,
        cliffTime: nowMs - 11 * DAY_MS,
        endTime: nowMs + 19 * DAY_MS,
        recoveryTime: nowMs + 49 * DAY_MS,
        cancellable: true,
      },
    },
    {
      label: "Smart Contract Security Audit — Milestone Grant",
      department: "Security",
      beneficiaryDisplay: "addr_test1qz8k...9m4r (You)",
      employerDisplay: "Acme Cardano Treasury (2/3)",
      role: "both",
      utxo: {
        input: { txHash: s2Seed.txHash, outputIndex: 1 },
        output: {
          address: `addr_test1w${SANDBOX_VAULT_HASH.slice(0, 48)}`,
          amount: [
            { unit: "lovelace", quantity: "2400000000" }, // 2,400 ADA remaining
            {
              unit: SANDBOX_VAULT_HASH + computeStreamId(s2Seed),
              quantity: "1",
            },
          ],
        },
      },
      datum: {
        streamId: computeStreamId(s2Seed),
        employer: { kind: "key", hash: SANDBOX_EMPLOYER_HASH },
        beneficiary: { kind: "key", hash: SANDBOX_USER_HASH },
        vesting: [{ policyId: "", assetName: "", total: 2_400_000_000n }],
        startTime: nowMs - 6 * DAY_MS,
        cliffTime: nowMs - 6 * DAY_MS,
        endTime: nowMs + 24 * DAY_MS,
        recoveryTime: nowMs + 54 * DAY_MS,
        cancellable: false,
      },
    },
    {
      label: "Data & Treasury Analyst — Q4 Onboarding Stream",
      department: "Analytics",
      beneficiaryDisplay: "addr_test1qp4t...7w2e",
      employerDisplay: "Acme Cardano Treasury (2/3)",
      role: "both",
      utxo: {
        input: { txHash: s3Seed.txHash, outputIndex: 0 },
        output: {
          address: `addr_test1w${SANDBOX_VAULT_HASH.slice(0, 48)}`,
          amount: [
            { unit: "lovelace", quantity: "3000000000" },
            {
              unit: SANDBOX_VAULT_HASH + computeStreamId(s3Seed),
              quantity: "1",
            },
          ],
        },
      },
      datum: {
        streamId: computeStreamId(s3Seed),
        employer: { kind: "key", hash: SANDBOX_EMPLOYER_HASH },
        beneficiary: {
          kind: "key",
          hash: "dd44556677889900aabbccddeeff0011223344556677889900112233",
        },
        vesting: [{ policyId: "", assetName: "", total: 3_000_000_000n }],
        startTime: nowMs - 2 * DAY_MS,
        cliffTime: nowMs + 5 * DAY_MS, // Pre-cliff stream!
        endTime: nowMs + 28 * DAY_MS,
        recoveryTime: nowMs + 58 * DAY_MS,
        cancellable: true,
      },
    },
    {
      label: "Frontend Systems Engineer — Biweekly Payroll",
      department: "Product",
      beneficiaryDisplay: "addr_test1qr9m...3k8n",
      employerDisplay: "Acme Cardano Treasury (2/3)",
      role: "outgoing",
      utxo: {
        input: { txHash: s4Seed.txHash, outputIndex: 2 },
        output: {
          address: `addr_test1w${SANDBOX_VAULT_HASH.slice(0, 48)}`,
          amount: [
            { unit: "lovelace", quantity: "1800000000" },
            {
              unit: SANDBOX_VAULT_HASH + computeStreamId(s4Seed),
              quantity: "1",
            },
          ],
        },
      },
      datum: {
        streamId: computeStreamId(s4Seed),
        employer: { kind: "key", hash: SANDBOX_EMPLOYER_HASH },
        beneficiary: {
          kind: "key",
          hash: "ee556677889900aabbccddeeff001122334455667788990011223344",
        },
        vesting: [{ policyId: "", assetName: "", total: 2_200_000_000n }],
        startTime: nowMs - 8 * DAY_MS,
        cliffTime: nowMs - 8 * DAY_MS,
        endTime: nowMs + 6 * DAY_MS,
        recoveryTime: nowMs + 36 * DAY_MS,
        cancellable: true,
      },
    },
    {
      label: "DevRel Sprint — Completed Deliverable",
      department: "Ecosystem",
      beneficiaryDisplay: "addr_test1qz8k...9m4r (You)",
      employerDisplay: "Acme Cardano Treasury (2/3)",
      role: "both",
      utxo: {
        input: { txHash: s5Seed.txHash, outputIndex: 0 },
        output: {
          address: `addr_test1w${SANDBOX_VAULT_HASH.slice(0, 48)}`,
          amount: [
            { unit: "lovelace", quantity: "620000000" }, // 620 ADA final claimable
            {
              unit: SANDBOX_VAULT_HASH + computeStreamId(s5Seed),
              quantity: "1",
            },
          ],
        },
      },
      datum: {
        streamId: computeStreamId(s5Seed),
        employer: { kind: "key", hash: SANDBOX_EMPLOYER_HASH },
        beneficiary: { kind: "key", hash: SANDBOX_USER_HASH },
        vesting: [{ policyId: "", assetName: "", total: 1_200_000_000n }],
        startTime: nowMs - 15 * DAY_MS,
        cliffTime: nowMs - 15 * DAY_MS,
        endTime: nowMs - 2 * HOUR_MS, // Finished! Ready for full claim & NFT burn
        recoveryTime: nowMs + 28 * DAY_MS,
        cancellable: true,
      },
    },
  ];
}

export function createInitialReceipts(nowMs: number): ReceiptRecord[] {
  return [
    {
      id: "rcpt-1",
      kind: "claim",
      timestampMs: nowMs - 18 * HOUR_MS,
      amountAda: "850.000000",
      counterparty: "Lead Protocol Engineer",
      txHash: "7f8b1c4d9a2e6f0132456789abcdef0123456789abcdef0123456789ab123456",
      note: "Partial withdrawal (continuing stream NFT preserved)",
      noteEs: "Retiro parcial (NFT del stream preservado en bóveda)",
    },
    {
      id: "rcpt-2",
      kind: "open_fee",
      timestampMs: nowMs - 2 * DAY_MS,
      amountAda: "12.000000",
      counterparty: "Protocol Fee Treasury",
      txHash: "4a9e3c1b7d0f8e2143658709abcdef0123456789abcdef0123456789cd789012",
      note: "FeeReceipt datum bound to Q4 Onboarding Stream (0.40%)",
      noteEs: "Datum FeeReceipt vinculado a Q4 Onboarding Stream (0,40%)",
    },
    {
      id: "rcpt-3",
      kind: "treasury_deposit",
      timestampMs: nowMs - 5 * DAY_MS,
      amountAda: "20000.000000",
      counterparty: "Acme Cardano Treasury",
      txHash: "9c1f2e3d4b5a69788796a5b4c3d2e1f00123456789abcdef0123456789ef3456",
      note: "SmartWallet Deposit validated on-chain",
      noteEs: "Depósito en SmartWallet validado on-chain",
    },
  ];
}
