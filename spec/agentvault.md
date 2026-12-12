# AgentVault protocol

## Overview

An **owner** puts funds in a **vault** and hands an **agent** (a bot or AI agent
holding its own key) the right to spend them under hard limits enforced by the
ledger: a budget per period, a list of allowed recipients and a cap on the
network fee. Every agent payment also accrues a **protocol fee** that the
vault must periodically pay to the AgentVault treasury.

A vault is a [contracts-library](https://github.com/input-output-hk/contracts-library)
**smart wallet** (v0.2.0). AgentVault adds one validator of its own,
`protocol_fee`, and composes it with four library pieces:

| Piece | Source | Role |
|---|---|---|
| `smart_wallet` | library | Holds the funds; spends need the agent's signature and every delegated script. |
| `settings` | library | Holds the vault's signer config `{ members: [agent], threshold: 1 }`. |
| `lovelace_spending_period_limit` | library | Budget: at most `max_spend` lovelace per `interval`. |
| `full_recipient_allow_list` | library | Payouts only to allowed addresses (the treasury is always allowed). |
| `fee_cap` | library | The network fee of a spend is at most `max_fee`. |
| `protocol_fee` | **AgentVault** | Accrues `fee_bps` of every payout and forces settlement to the treasury. |

## Actors

| Actor | Role |
|---|---|
| Owner | Wallet `admin`. Creates, reconfigures and closes the vault; owns the vault's Settings instance. |
| Agent | The only Settings member. Signs every `Spend`. |
| Treasury | AgentVault's payment credential; receives protocol fees. |

## Validator: `protocol_fee` (withdraw-0 spender)

### Parameters

| Name | Type | Meaning |
|---|---|---|
| `wallet` | `Credential` | The vault's payment credential (`Script(wallet_hash)`). |
| `wallet_token_name` | `AssetName` | The vault NFT's asset name. |
| `treasury` | `Credential` | Payment credential that receives fees. |
| `fee_bps` | `Int` | Fee rate in basis points, `1..=1000`. |
| `max_accrued` | `Lovelace` | Unpaid fee above which spends are blocked until settled; `> 0`. |

### State

Its entry in the wallet datum's `spenders` map is an `Int`: `accrued`, the
unpaid protocol fee in lovelace. It starts at `0`.

### Rules

**`publish` / `RegisterCredential`**: parameters are valid (`1 <= fee_bps <= 1000`,
`max_accrued > 0`) and the initial state in the NFT-bearing wallet output is `0`.

**`publish` / `UnregisterCredential`**: accepted only when the script is leaving
the wallet, or is re-registered in the same transaction (library rule
`reference_publish`).

**`withdraw`** (runs on every `Spend`):

1. `paid` = lovelace in outputs whose payment credential is `treasury` **and**
   whose inline datum is the vault's `wallet_hash` (the tag).
2. `outflow` = lovelace on NFT-bearing wallet inputs minus lovelace on
   NFT-bearing wallet outputs.
3. `base` = `max(0, outflow - paid)`.
4. `charge` = `ceil(base * fee_bps / 10_000)`.
5. `new = accrued_in + charge - paid` where `accrued_in` is read from the wallet
   input datum.
6. The wallet output datum must hold exactly `new`, and `0 <= new <= max_accrued`.

So the agent can make small payments while the fee accrues, and once the
unpaid fee would pass `max_accrued` the next payment must include a tagged
treasury output that settles it.

**Off-chain floor.** The off-chain rejects `max_accrued < 2 ADA`. The builder
always settles the full `accrued + charge` and resets the state to 0, and that
treasury output must clear the minimum UTxO value; settlement only happens above
`max_accrued`, so a lower cap could produce an output too small to be valid.

### Why the tag

Several vaults can be spent in one transaction. Without the tag, one treasury
output could be counted by every vault's `protocol_fee` (double satisfaction).
With it, each instance counts only outputs tagged with its own vault hash, and
the vault hash is unique per vault (one-shot seed).

## Transactions

All are built with the library's MeshJS parts.

| Action | Signed by | What happens |
|---|---|---|
| Create vault | Owner | Launch the vault's Settings (`members: [agent]`), mint the vault NFT, register the four spender scripts, fund the vault, send the agent a small ADA float for fees and collateral. |
| Deposit | Anyone | Add funds (no depositor scripts: deposits are open). |
| Publish reference scripts | Owner | Optional, once: five unspendable outputs holding the wallet and spender scripts (see below). |
| Agent payment | Agent | `Spend`: one payout to an allowed recipient; every spender runs; when needed, a tagged treasury output settles accrued fees. |
| Revoke agent | Owner | Settings `propose` + `apply` replacing the member with the owner's key. Takes effect after `apply_delay`. |
| Close (kill switch) | Owner | `Close`: burn the NFT, unregister the scripts, return all funds to the owner. Immediate. |

## Reference scripts

Carrying the wallet script and the four spenders inline made an agent payment
cost about 1 ADA in network fees. The owner can instead publish each of the five
scripts once as a **reference script** and every later transaction (agent
payment, deposit, close) points at those outputs. This changes no script, no
hash and no rule, so a vault created without them keeps working and can get
them later (`just vault-publish-refs` in `off-chain/`).

- **Where.** Five outputs (one script each, no datum) at the script address of
  the native script `sig(owner_key_hash)`. Only the owner can spend them, and
  wallets do not list them as ordinary funds (the payment credential is a
  script).
- **Cost: a refundable deposit.** The owner pays the transaction fees and locks
  the min-ADA of the five outputs (it scales with script size, tens of ADA).
  `Close` spends those outputs and returns their ADA to the owner together
  with the vault's funds.
- **Removal is harmless.** A transaction names each script by hash, so the
  ledger runs exactly the script with that hash wherever it comes from. If the
  owner (or a thief of the owner key) spends the reference outputs, vault
  transactions fall back to inline scripts (higher fee, same rules): no
  security impact. The off-chain builders check the references still exist and
  otherwise use inline scripts, as for a vault that never published them.
- **Close** carries its scripts inline, because it spends the reference outputs
  and a transaction cannot spend and read the same output.
- **Recorded in** `VaultDeployment.referenceScripts` (`vault.json`), optional.
  Only the wallet and the four spenders are published; Settings transactions
  (revoke) still carry the Settings script inline.
- **Not a trust point.** A transaction names the script by hash, so the ledger
  runs exactly the script with that hash whatever output it sits in.

## Off-chain and dApp

- CLI (`just` in `off-chain/`): `vault-create`, `vault-deposit`, `agent-pay`,
  `vault-publish-refs`, `vault-status`, `vault-revoke`, `vault-close`.
- Frontend views: Create vault, Dashboard (balance, period budget, accrued fee),
  Owner controls (deposit, revoke, close) and the Agent simulator (pays as the
  demo agent whose key the browser keeps).
- **AI agent chat** (`off-chain/src/chat/`, `just agent-server`, Node only). A
  `node:http` server (`POST /session`, `GET /session/:token`,
  `POST /session/:token/vault`, `POST /session/:token/sweep`, `POST /chat`,
  `GET /health`) lets a browser talk to a Gemini agent (`@google/genai`, own
  tool loop, `pay` and `vault_status` tools). A visitor has one of two session
  kinds; the agent key is always generated by the server and never leaves it.
  - *Test vault:* a sponsor wallet (the owner `MNEMONIC`, optional, testnet
    only) creates and owns a vault from a warm pool; idle vaults are closed by
    the sponsor (`buildClose`).
  - *Own wallet:* the visitor owns the vault. The server issues the session's
    agent address and a suggested policy (20 ADA per day, 2 ADA fee cap, the
    supplier as the only recipient); the visitor's wallet creates the vault and
    funds the agent float. The browser then sends the deployment, and the
    server binds it only after reading the chain: right network, the vault
    exists, its Settings member is this session's agent key, and the supplier
    is on the allow list. The visitor closes the vault with their own wallet;
    the server never does. After the close, `sweep` sends what is left of the
    agent's float to the owner address recorded in the deployment.
  - The agent obeys any request, so the vault's rules are the only defence: a
    payment the rules reject is reported as blocked and no money moves. If the
    agent's float is too small for fees and collateral, `pay` says so. Limits:
    per-IP sessions and chats, caps on live sessions and on accepted payments
    per hour, one payment at a time per vault.
  - `/health` reports which ways in are available. Without the sponsor
    mnemonic the test-vault option is off and the own-wallet one still works.
- Creation sends the agent a 10 ADA float: the agent pays no fee (the vault does)
  but must put up a collateral UTxO for every script transaction.
- Policy checks refuse an allow list that contains the agent's own address.

## Invariants

- **I1** An agent spend that breaks any rule (budget, recipient, fee cap,
  protocol fee) fails phase-2 validation: no funds move.
- **I2** The owner can always recover the funds in one transaction (`Close`).
- **I3** The accrued fee never exceeds `max_accrued` and never goes negative.
- **I4** A treasury output can settle the fee of at most one vault.
- **I5** The agent cannot change the vault's rules: only the owner
  (`UpdatePermissions`, `Close`, Settings) can.

## Known limits

- Budgets count lovelace only. Vaults hold ADA only in this version.
- A vault is one UTxO: one agent payment per block.
- Each spender script takes a refundable stake-registration deposit (returned
  on `Close`).
- The library is v0.2.0, pre-release and not audited.
