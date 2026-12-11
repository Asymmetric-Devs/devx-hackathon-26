# CardanoStream Protocol Specification

Continuous per-second token streaming and corporate payroll treasury protocol on Cardano, composing [contracts-library](https://github.com/input-output-hk/contracts-library) (`v0.2.0`) with custom Aiken Plutus V3 validators (`stream_vault` and `payroll_guard`).

---

## 1. Overview

Employers, DAOs, and clients lock ADA or native tokens into **CardanoStream** vaults that release funds continuously and linearly from `start_time` to `end_time` (subject to an optional `cliff_time`). Beneficiaries withdraw accrued funds permissionlessly at any time without needing employer cooperation.

- **Protocol monetization:** Opening streams enforces an on-chain protocol fee (`fee_bps` with a `min_fee_lovelace` floor) routed to `treasury_credential`, configured in a timelocked `ContractsLibrary::Settings` UTxO.
- **Corporate treasury mode:** Organizations can fund a `ContractsLibrary::SmartWallet` guarded by `lovelace_spending_period_limit` (per-period budget cap) and our custom withdraw-0 `payroll_guard` (ensuring treasury outflows go strictly to `stream_vault` streams, protocol fees, and tx fees).
- **Early cancellation vs. irrevocable streams:** Payroll streams (`cancellable = True`) allow the employer to cancel before `end_time` using a finite `upper_bound`, automatically paying all accrued-unclaimed wages to the beneficiary and returning only the unearned remainder to the employer. Irrevocable grants (`cancellable = False`) lock the full schedule for the beneficiary until `recovery_time`.

---

## 2. Actors

| Actor | Role |
|---|---|
| **Protocol Admin** | Owns the `Settings` instance (`propose_auth` / `apply_auth`), adjusting `pause_protocol`, `fee_bps`, `min_fee_lovelace`, and `treasury_credential` through timelocked `Propose -> Apply`. |
| **Employer / Corporate Treasury** | An EOA key or a `ContractsLibrary::SmartWallet` script credential that funds streams, optionally cancels `cancellable` streams early, or recovers unclaimed funds after `recovery_time`. |
| **Beneficiary** | An EOA key or script credential that withdraws accrued funds (`Claim`) permissionlessly at any time from `cliff_time` onward. |

---

## 3. Assets

- **Stream Identity NFT (`stream_id`):** A 1-of-1 native token minted under `stream_vault`'s policy ID with asset name `blake2b_256(seed_utxo.transaction_id || uint32_be(seed_utxo.output_index))`. Because `seed_utxo` must be spent on mint, each `stream_id` is globally unique and stays locked inside the `stream_vault` UTxO until full claim, early cancel, or recovery burns `-1`.
- **Streamed Assets:** ADA and/or any native tokens listed in `StreamDatum.vesting` (`List<VestedAsset>` from `contracts_library/vesting/types`).

---

## 4. Validators & Modules

### 4.1 `Settings` (`contracts-library` `settings_typed`, precompiled)

Holds `ProtocolSettings { params: StreamProtocolParams }` (`Constr(0, [_])`):

```aiken
pub type StreamProtocolParams {
  pause_protocol: Bool,
  fee_bps: Int,                 // 0..=1000 (basis points, 100 = 1%)
  min_fee_lovelace: Int,        // floor fee when fee_bps > 0 (e.g. 1_500_000)
  treasury_credential: Credential,
}
```

- `pause_protocol = True` **only** blocks `OpenStreams`. Existing beneficiaries can always `Claim` earned wages (non-custodial guarantee).

### 4.2 `stream_vault` (custom multivalidator: `mint` + `spend`)

**Parameters:** `(settings_policy: PolicyId, settings_token_name: AssetName)` — yields a single canonical policy ID and script address for all streams.

**Inline Datum (`StreamDatum`):**

```aiken
pub type StreamDatum {
  stream_id: AssetName,
  employer: Credential,
  beneficiary: Credential,
  vesting: List<VestedAsset>, // strictly ascending (policy, name), all total > 0
  start_time: Int,            // POSIX ms
  cliff_time: Int,            // POSIX ms (start_time <= cliff_time <= end_time)
  end_time: Int,              // POSIX ms (> start_time)
  recovery_time: Int,         // POSIX ms (> end_time)
  cancellable: Bool,
}
```

**Receipt Datums (Anti-Double-Satisfaction):**
- `FeeReceipt { stream_id: AssetName }` — attached inline to each protocol fee output on `OpenStreams`.
- `CancelPayoutReceipt { stream_id: AssetName }` — attached inline to each beneficiary accrued payout output on `CancelEarly`.

**Mint Redeemer (`StreamMintRedeemer`):**
- `OpenStreams { entries: List<OpenEntry> }` where `OpenEntry { seed_utxo, stream_out_ix, fee_out_ix }`:
  - Reads `Settings` reference input; requires `!pause_protocol` and valid fee bounds (`0 <= fee_bps <= 1000`, `min_fee_lovelace >= 0`).
  - For each entry: requires `seed_utxo` spent, unique `stream_id`, valid schedule & non-empty strictly sorted `vesting` with `total > 0`, `employer` authorized, `outputs[stream_out_ix]` locked at `Script(policy_id)` with verbatim `StreamDatum`, exact `1` `(policy_id, stream_id)` NFT, clean assets, full funding, and no reference script.
  - When `required_fee > 0` (`max(min_fee_lovelace, ada_total * fee_bps / 10_000)`): requires `outputs[fee_out_ix]` paid to `treasury_credential` with `lovelace >= required_fee`, no reference script, and inline `FeeReceipt { stream_id }`.
  - Requires exact mint accounting across `policy_id`: `+1` for each unique `stream_id` in `entries`, zero other tokens.
- `CloseStreams`: allows only `-1` burns under `policy_id`.

**Spend Redeemer (`StreamSpendRedeemer`):**
- Requires inline `StreamDatum`, `1` `(own_policy, datum.stream_id)` NFT in the spent UTxO, and valid schedule/bundle.
- `Claim { cont_out_ix }`:
  - Requires `beneficiary` authorization and `Finite(now)` on `validity_range.lower_bound` with `now >= cliff_time`.
  - Does **not** check `pause_protocol`.
  - If `now >= end_time`: requires `cont_out_ix == None` and `-1` NFT burn.
  - If `now < end_time`: requires `outputs[cont_out_ix]` at identical full address, verbatim inline datum, no reference script, `1` NFT preserved (mint == `0`), clean assets, and `quantity >= asset.total - vested_quantity(asset.total, start_time, end_time, now)` for every vested asset.
- `CancelEarly { payout_out_ix }`:
  - Requires `datum.cancellable == True`, `employer` authorization, `Finite(cancel_time)` on `validity_range.upper_bound` with `cancel_time < datum.end_time`, and `-1` NFT burn.
  - Computes per-asset `owed`: `0` if `cancel_time < cliff_time`, else `max(0, current_in_utxo - (total - vested_quantity(total, start_time, end_time, cancel_time)))`.
  - If any asset has `owed > 0`, requires `outputs[payout_out_ix]` paid to `datum.beneficiary` with no reference script, inline `CancelPayoutReceipt { stream_id }`, and `>= owed` for each owed asset.
- `Recover`:
  - Requires `employer` authorization, `interval.is_entirely_after(validity_range, datum.recovery_time)`, and `-1` NFT burn.

### 4.3 `payroll_guard` (custom withdraw-0 Smart Wallet spender: `publish` + `withdraw`)

**Parameters:** `(wallet: Credential, wallet_token_name: AssetName, stream_vault_hash: ScriptHash, settings_policy: PolicyId, settings_token_name: AssetName)`

- Composes with `ContractsLibrary::SmartWallet` (`reference_publish` and `reference_withdraw` from `contracts_library/smart_wallet/withdrawal`).
- On every treasury spend, reads `Settings` reference input and verifies net asset conservation:
  - `net_lovelace_out(wallet) <= net_lovelace_in(stream_vault) + net_lovelace_in(treasury_credential) + tx.fee`
  - For every non-ADA asset leaving `wallet`: `net_token_out(wallet) <= net_token_in(stream_vault)`

---

## 5. Transactions

1. **Launch Protocol Settings:** Mint settings NFT with `StreamProtocolParams` (`pause_protocol = False`, `fee_bps`, `min_fee_lovelace`, `treasury_credential`).
2. **Open Streams (EOA or Smart Wallet):** Spend seed UTxO(s) (and optionally Smart Wallet + `payroll_guard` + `lovelace_spending_period_limit`), reference `Settings`, mint `+1` stream NFT(s), output stream UTxO(s) at `stream_vault`, output `FeeReceipt` UTxO(s) at `treasury_credential`.
3. **Claim Stream:** Beneficiary spends stream UTxO with finite `lower_bound >= cliff_time`. Outputs continuing stream UTxO (before `end_time`) or burns `-1` stream NFT (at/after `end_time`).
4. **Cancel Early:** Employer spends cancellable stream UTxO with finite `upper_bound < end_time`, burns `-1` stream NFT, pays accrued `CancelPayoutReceipt` output to beneficiary (if `owed > 0`), and reclaims unearned remainder.
5. **Recover:** Employer spends stream UTxO after `recovery_time` and burns `-1` stream NFT.

---

## 6. Security Invariants

1. **Stream NFT Uniqueness:** Every `stream_id` binds deterministically to a consumed `seed_utxo`, preventing collisions or duplicate mints.
2. **Double-Satisfaction Prevention:** Batch `OpenStreams` tags every fee output with `FeeReceipt { stream_id }`; batch `CancelEarly` tags every payout output with `CancelPayoutReceipt { stream_id }`; partial `Claim` binds continuing outputs via the unique `stream_id` NFT and verbatim `StreamDatum`.
3. **Non-Custodial Wages:** `Claim` never consults `pause_protocol`; an admin pause can only halt new stream creation.
4. **Anti-Backdating on Cancellation:** `CancelEarly` reads `validity_range.upper_bound` (`Finite`), ensuring an employer cannot backdate a validity window to erase accrued wages.
5. **Treasury Outflow Isolation:** `payroll_guard` prevents any Smart Wallet spend from routing funds outside `stream_vault`, `treasury_credential`, and transaction fees.
