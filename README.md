# AgentVault

Spending limits for bots and AI agents, enforced by the Cardano ledger.

An owner funds a vault and gives an agent its own key. The agent can pay, but
only within rules the chain checks on every transaction: a budget per period,
an allow list of recipients and a cap on the network fee. A payment that breaks
a rule fails validation and no funds move. The owner can revoke the agent or
close the vault and take the funds back in one transaction.

Built for the Cardano DevX Hackathon 2026.

## Team

- _TBD_

## How it works

A vault is a [contracts-library](https://github.com/input-output-hk/contracts-library)
**smart wallet** (v0.2.0). Its spend rules are withdraw-0 scripts that must all
approve every agent payment:

| Rule | Script | Source |
|---|---|---|
| Budget per day/week | `lovelace_spending_period_limit` | contracts-library |
| Allowed recipients | `full_recipient_allow_list` | contracts-library |
| Network fee cap | `fee_cap` | contracts-library |
| Protocol fee (revenue) | `protocol_fee` | **this repo** (`on-chain/validators/protocol_fee.ak`) |

The agent is the only member of the vault's **Settings** instance (also from
contracts-library), so the owner can swap it out without redeploying.

`protocol_fee` accrues a fee (in basis points) on every agent payment in the
vault's own datum and forces the vault to pay it to the treasury once it
reaches a threshold. Treasury outputs are tagged with the vault's script hash,
so one output can't settle two vaults. Full rules and invariants:
[`spec/agentvault.md`](spec/agentvault.md).

## Deployed on Preprod

| Item | Value |
|---|---|
| Demo vault address | _TBD_ |
| Vault NFT policy id (smart wallet script hash) | _TBD_ |
| Settings policy id | _TBD_ |
| `protocol_fee` script hash | _TBD_ |
| Treasury address | _TBD_ |

All scripts are parameterized per vault (one-shot seed), so every new vault
gets its own addresses. The values above belong to the demo vault created with
`just -f off-chain/Justfile vault-create`.

## Run the frontend against Preprod

```bash
cp frontend/.env.example frontend/.env   # add a Preprod Blockfrost project id
just frontend
```

Then open the printed URL and connect a CIP-30 wallet (Eternl, Lace, …) set to
Preprod. The app creates a demo agent key in the browser so you can try a valid
payment and two that the chain rejects.

## Build and test

Requires [Aiken](https://aiken-lang.org) v1.1.24, Node 22+, [just](https://just.systems)
and, for the end-to-end test, [Yaci DevKit](https://devkit.yaci.xyz)
(`npm install -g @bloxbean/yaci-devkit`).

```bash
just build   # on-chain blueprint, off-chain library, frontend
just test    # Aiken tests, unit tests, then the full vault lifecycle on a local Yaci devnet
```

The off-chain CLI (`just -f off-chain/Justfile --list`) drives the same
lifecycle from a terminal: `vault-create`, `vault-deposit`, `agent-pay`,
`vault-status`, `vault-revoke`, `vault-close`. Secrets go in
`off-chain/.env.local` (see `off-chain/.env.example`).

## Layout

```
on-chain/    Aiken: protocol_fee validator and tests (writes blueprint/plutus.json)
off-chain/   MeshJS: vault library and CLI
frontend/    Vite + React dApp
devnet/      Yaci DevKit end-to-end test harness
spec/        Protocol specification
```

## Attribution

- Scaffolded with [cardano-init](https://github.com/input-output-hk/cardano-init) v0.6.1.
- Smart wallet, Settings and the library withdrawal scripts:
  [contracts-library](https://github.com/input-output-hk/contracts-library) v0.2.0
  (`@contracts-library/meshjs`, `input-output-hk/contracts-library-aiken`), Apache-2.0.
- [MeshJS](https://meshjs.dev), [Aiken stdlib](https://github.com/aiken-lang/stdlib).

The contracts-library is pre-release and not audited; neither is this project.
