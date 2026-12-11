# CardanoStream

Continuous per-second token streaming and corporate payroll treasury protocol for Cardano.

CardanoStream lets companies, DAOs, and clients stream ADA and native tokens continuously over time instead of issuing lump-sum payouts. Beneficiaries watch their balance accrue every second and withdraw earned funds permissionlessly at any time, while finance teams fund a multisig Smart Wallet treasury guarded by on-chain spending caps, outflow isolation, and real-time runway analytics.

## Repository Structure

```text
devx-hackathon-26/
├── Justfile                    # Top-level build, test, clean, and frontend commands
├── AGENTS.md                   # Monorepo interface contract
├── .env                        # Shared network & local devnet connection seam
├── spec/
│   └── cardanostream.md        # Protocol specification (datums, redeemers, invariants)
├── on-chain/                   # Aiken v1.1.24 Plutus V3 validators (produces blueprint/plutus.json)
├── off-chain/                  # MeshJS v2 TypeScript SDK, CLI, CIP-33 ref scripts & analytics engine
├── frontend/                   # React + Vite + TypeScript web application (CIP-30 & Local Sandbox)
├── devnet/                     # Yaci DevKit local chain & integration smoke test
└── blueprint/                  # Generated CIP-57 Plutus blueprint (plutus.json)
```

## Quick Start

### Prerequisites

- [Just](https://just.systems) (`just`)
- [Aiken](https://aiken-lang.org) `v1.1.24`
- Node.js `>= 20` (tested on Node `22`)
- Docker *(only required for local Yaci DevKit integration tests — not required to run the frontend locally or against Preprod)*

### Build & Run Tests

```bash
just build          # Build on-chain blueprint, off-chain SDK, and frontend bundle
just test           # Build and run all Aiken, MeshJS, frontend, and Yaci DevKit tests
just clean          # Remove all build artifacts and blueprint/plutus.json
```

Component-level commands:

```bash
just test-on-chain  # 36 Aiken unit & adversarial validator tests
just test-off-chain # MeshJS unit, analytics, and live Yaci DevKit E2E tests
just test-frontend  # Frontend CSV payroll parser & validation tests
```

### Run the Frontend Locally

```bash
just frontend
```

The command builds the blueprint and off-chain SDK, then starts the local web app at `http://localhost:5173`.

- **Local Sandbox (no API key required):** Leave `VITE_PROVIDER_KEY` empty to explore all views locally — live per-second BigInt counters, withdrawals, protocol pause simulation, Smart Wallet spending-limit enforcement, `payroll_guard` siphon rejection, CSV batch payroll, early cancellation splits, and runway forecasting.
- **Cardano Preprod (CIP-30 wallet):** Copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env.local` and supply your Preprod provider key (Demeter, Blockfrost, or Koios), or configure the provider directly from the in-app **Provider** modal. Connect any CIP-30 Preprod wallet (Lace, Eternl, Vespr, or Nami).

## Protocol Architecture

CardanoStream composes audited-pattern primitives from IOG's [contracts-library](https://github.com/input-output-hk/contracts-library) (`v0.2.0`) with two custom Aiken Plutus V3 validators. Full specification in [`spec/cardanostream.md`](spec/cardanostream.md).

### On-Chain Components

| Component | Source | Role |
|---|---|---|
| `stream_vault` | Custom Aiken (`on-chain/validators/stream_vault.ak`, 5,704 B) | Parameterized multivalidator (`mint` + `spend`). Mints 1-of-1 `stream_id` NFTs, enforces on-chain protocol fees via `FeeReceipt`, releases funds linearly per second (`Claim`), handles employer `CancelEarly` with accrued `CancelPayoutReceipt` protection, and supports post-expiry `Recover`. |
| `payroll_guard` | Custom Aiken (`on-chain/validators/payroll_guard.ak`, 3,782 B) | Withdraw-0 `SmartWallet` spender validator. Enforces net value conservation so treasury outflows can only go to `stream_vault`, the protocol fee treasury, and transaction fees. |
| `Settings` (`settings_typed`) | `@contracts-library/meshjs` / `contracts-library-aiken` `v0.2.0` | Timelocked global protocol configuration (`pause_protocol`, `fee_bps`, `min_fee_lovelace`, `treasury_credential`). Pausing blocks new stream creation while preserving beneficiary withdrawals. |
| `SmartWallet` | `@contracts-library/meshjs` / `contracts-library-aiken` `v0.2.0` | Corporate multisig treasury with threshold approval (`WalletConfig`) and CIP-33 reference scripts to stay well under Cardano's 16 KB transaction limit. |
| `lovelace_spending_period_limit` | `@contracts-library/meshjs` / `contracts-library-aiken` `v0.2.0` | Withdraw-0 rolling-period ADA spending cap guarding the corporate Smart Wallet treasury. |
| `linear_vesting` math | `contracts_library/vesting/math` (`v0.2.0`) | Deterministic integer linear vesting curve (`vested_quantity`) shared between on-chain validation and off-chain live accounting. |

### Unparameterized Blueprint Script Hashes

| Validator | Unparameterized Hash (`blueprint/plutus.json`) |
|---|---|
| `stream_vault` | `ed6b6a244f038f262a3eea09d3fb5efca68f30864d413d5c28436d89` |
| `payroll_guard` | `495ac7dce6d2213b48e0ff94f78429540fe2df0be5abeb3c9be7464a` |

### Cardano Preprod Deployment

> Preprod script addresses, policy IDs, and CIP-33 reference script UTxOs will be populated here upon Preprod deployment.

| Contract / Instance | Network | Policy ID / Script Hash | Script Address / Reference |
|---|---|---|---|
| `Settings` (`ProtocolSettings`) | Preprod | *Pending deployment* | *Pending deployment* |
| `stream_vault` (parameterized) | Preprod | *Pending deployment* | *Pending deployment* |
| `SmartWallet` (demo treasury) | Preprod | *Pending deployment* | *Pending deployment* |
| `payroll_guard` (parameterized) | Preprod | *Pending deployment* | *Pending deployment* |

## Off-Chain CLI & Local Devnet

The `off-chain/` package exposes both a browser-safe TypeScript library (imported by `frontend/`) and a Node CLI:

```bash
just -f off-chain/Justfile settings-init 0 40             # Launch Settings (40 bps fee, 0s delay)
just -f off-chain/Justfile open <bech32> 50000000 86400   # Open a 50 ADA 24h stream
just -f off-chain/Justfile list                           # List active stream UTxOs
just -f off-chain/Justfile pause                          # Pause new stream creation (claims stay open)
just -f off-chain/Justfile unpause                        # Resume new stream creation
```

To run end-to-end tests against a local ephemeral Yaci DevKit chain (requires Docker):

```bash
just test-integration
```

For a persistent local devnet that populates `.env` automatically:

```bash
just -f devnet/Justfile dev
```

## Network Configuration

The off-chain CLI reads `CARDANO_NETWORK` from root [`.env`](.env). When local devnet variables (`INDEXER_URL`, etc.) are blank, it falls back to Demeter's Blockfrost-compatible endpoint (`DEMETER_API_KEY`). Frontend network and provider settings live in [`frontend/.env.example`](frontend/.env.example).

## Team

Built by **Asymmetric Devs** for Cardano DevX Hackathon 2026:

- *Team member names, GitHub handles, and roles to be finalized before submission.*

## Open-Source Attributions

- [cardano-init](https://github.com/input-output-hk/cardano-init) — Monorepo scaffold and component contract
- [contracts-library](https://github.com/input-output-hk/contracts-library) (`v0.2.0`) — `Settings`, `SmartWallet`, `lovelace_spending_period_limit`, and linear vesting math primitives
- [Aiken](https://aiken-lang.org) (`v1.1.24`) — Smart contract compiler and test runner
- [MeshJS](https://meshjs.dev) (`@meshsdk/core v2.0.1`) — Off-chain transaction builder and CIP-30 wallet integration
- [Yaci DevKit](https://devkit.yaci.xyz) (`v0.12`) — Local Cardano devnet for integration testing
- [React](https://react.dev), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com), and [Lucide](https://lucide.dev) — Frontend stack
