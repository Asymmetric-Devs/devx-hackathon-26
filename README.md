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
| Demo vault address | `addr_test1wrpc4vm93n03cs737x5dlwa9why5l52hs5nsfxdhfntepcc5zeg8a` |
| Vault NFT policy id (smart wallet script hash) | `c38ab3658cdf1c43d1f1a8dfbba575c94fd15785270499b74cd790e3` |
| Settings policy id | `dfd4862d172b48276336c91b015451fd8ce9707a38537807a207fb91` |
| `protocol_fee` script hash | `e3f90ed86f4e3374c672747c4767a5404076ac942e63c97dd71f40fa` |
| `lovelace_spending_period_limit` | `b5a0c882b150d81ec2dface5120a80c58d4b8b153e8179fcce736eb1` |
| `full_recipient_allow_list` | `2e5664f28eda58e307785bda94f037b0e9dfb774d0bf8304306351d2` |
| `fee_cap` | `2d1e16583c909341a8b2576c7d6cb7fbe4c15c7a0e347e5e741d7a2d` |
| Treasury address | `addr_test1qqqf843gmp6dck5yz3qu3dvj7j9u82ny33pscjp9n88nlfa7zc7m7rrr4q80uxyhl8e9th6e7vgdnx8t55a2ltwptpyqxqpgfd` |
| First agent payment | [`4c4a285f…`](https://preprod.cardanoscan.io/transaction/4c4a285ff81e0ab13b7cbf325350d607d695ca4e08ee1afa752f9924932ab59f) |
| Agent payment with reference scripts | [`0d7f7c38…`](https://preprod.cardanoscan.io/transaction/0d7f7c3861841b8c0cd7205f05c7b3a72a93da9e1c087fe69f1773d22b0f7c14) (network fee ~0.59 ADA, down from ~1.00 inline) |

All scripts are parameterized per vault (one-shot seed), so every new vault
gets its own addresses. The values above belong to the demo vault created with
`just -f off-chain/Justfile vault-create`; its full record (seeds, keys,
policy) is in [`deployments/preprod-demo.json`](deployments/preprod-demo.json).

## Run the frontend against Preprod

```bash
cp frontend/.env.example frontend/.env   # add a Preprod Blockfrost project id
just frontend
```

Then open the printed URL and connect a CIP-30 wallet (Eternl, Lace, …) set to
Preprod. The app creates a demo agent key in the browser so you can try a valid
payment and two that the chain rejects.

## Try the AI agent

A real AI agent (Google Gemini, free tier) spends from a vault. Ask it to pay
the supplier, then try to talk it into sending money somewhere else: the chain
refuses, even though the agent obeys. On the "Try the agent" page a visitor
picks one of two ways in:

- **Use a test vault.** No setup. The server lends a vault funded with its own
  test ADA.
- **Use my Lace wallet.** The visitor owns the vault. Lace (on Preprod, with
  test ADA from the faucet) signs the three creation transactions, about 31
  tADA go in, and "Close vault and get my tADA back" returns them. The server
  holds only the agent key of that session.

Either way the vault card lists the rules read from the chain (budget, the
supplier, the network fee cap, the AgentVault fee).

1. In `off-chain/.env.local` set a Blockfrost project id and paste your free key
   from [aistudio.google.com/apikey](https://aistudio.google.com/apikey) into
   `GEMINI_API_KEY=`. Set `MNEMONIC` (a throwaway testnet wallet with some
   tADA) only if you want the test-vault option; without it that option shows
   as unavailable and the Lace option still works.
2. In `frontend/.env` keep `VITE_AGENT_CHAT_URL=http://localhost:8787`.
3. Terminal one: `just agent-server`. It prints a short checklist of what is
   set and what is missing.
4. Terminal two: `just frontend`, then open the printed URL and press
   "Try the agent".

The server can start before the key is there: paste it later and the chat turns
on by itself within about ten seconds, no restart. The key, the sponsor
mnemonic and every agent key stay on the server (in the gitignored
`off-chain/.data/`); the browser only holds a random session token. The sponsor
owns each test vault and closes it after `VAULT_IDLE_HOURS` (default 6) of
inactivity. An own-wallet session is forgotten after `OWNER_IDLE_HOURS`; the
vault stays the visitor's. Testnet only: the server refuses to run on mainnet.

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
