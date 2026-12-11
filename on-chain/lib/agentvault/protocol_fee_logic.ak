//// AgentVault — the `protocol_fee` withdrawal script's logic. Every vault
//// spend accrues `fee_bps` of its payout as unpaid fee (`accrued`, the
//// script's own `Int` state in the wallet datum), and treasury outputs tagged
//// with the vault's hash settle it. See `spec/agentvault.md`.

use aiken/collection/list
use aiken/crypto.{ScriptHash}
use cardano/address.{Credential}
use cardano/assets.{AssetName, Lovelace}
use cardano/transaction.{InlineDatum, Output, Transaction}
use contracts_library/smart_wallet/checks.{sum_at_credential}
use contracts_library/smart_wallet/withdrawal

/// Basis-point denominator: `fee_bps / 10_000` is the fee rate.
pub const bps_denominator: Int = 10_000

/// Highest allowed `fee_bps` (10%).
pub const max_fee_bps: Int = 1000

/// Parameters are valid: `1 <= fee_bps <= 1000` and `max_accrued > 0`.
pub fn params_valid(fee_bps: Int, max_accrued: Lovelace) -> Bool {
  fee_bps >= 1 && fee_bps <= max_fee_bps && max_accrued > 0
}

/// `ceil(base * fee_bps / 10_000)` for a non-negative `base`.
pub fn charge(base: Lovelace, fee_bps: Int) -> Lovelace {
  ( base * fee_bps + bps_denominator - 1 ) / bps_denominator
}

/// Lovelace in `outputs` whose payment credential is `treasury` and whose
/// inline datum is exactly `wallet_hash` (the tag). Untagged outputs, datum
/// hashes and outputs tagged with any other value count as 0, so one treasury
/// output can settle the fee of at most one vault.
pub fn tagged_paid(
  outputs: List<Output>,
  treasury: Credential,
  wallet_hash: ScriptHash,
) -> Lovelace {
  let tag: Data = wallet_hash
  list.foldl(
    outputs,
    0,
    fn(output, acc) {
      if output.address.payment_credential == treasury && output.datum == InlineDatum(
        tag,
      ) {
        acc + assets.lovelace_of(output.value)
      } else {
        acc
      }
    },
  )
}

/// The state after a spend: `accrued_in + charge(max(0, outflow - paid)) - paid`.
/// The caller bounds the result to `0..=max_accrued`.
pub fn next_accrued(
  accrued_in: Lovelace,
  outflow: Lovelace,
  paid: Lovelace,
  fee_bps: Int,
) -> Lovelace {
  let base = if outflow > paid {
    outflow - paid
  } else {
    0
  }
  accrued_in + charge(base, fee_bps) - paid
}

/// Whole-transaction check run on every vault `Spend`: reads `accrued` from
/// the NFT-bearing wallet input, computes the wallet's lovelace outflow and the
/// tagged treasury payments, and requires the wallet output to hold exactly
/// the next state, within `0..=max_accrued`. Fails if the wallet input or
/// output is missing, or either state is not an `Int`.
pub fn spend_valid(
  self: Transaction,
  wallet: Credential,
  wallet_token_name: AssetName,
  own_hash: ScriptHash,
  treasury: Credential,
  fee_bps: Int,
  max_accrued: Lovelace,
) -> Bool {
  expect address.Script(wallet_hash) = wallet
  expect accrued_in: Int = withdrawal.own_withdrawal_data_in(
    self,
    wallet,
    wallet_token_name,
    own_hash,
  )
  expect accrued_out: Int = withdrawal.own_withdrawal_data(
    self,
    wallet,
    wallet_token_name,
    own_hash,
  )
  let wallet_in = sum_at_credential(
    list.map(self.inputs, fn(input) { input.output }),
    wallet,
    wallet_token_name,
  )
  let wallet_out = sum_at_credential(self.outputs, wallet, wallet_token_name)
  let outflow = assets.lovelace_of(wallet_in) - assets.lovelace_of(wallet_out)
  let paid = tagged_paid(self.outputs, treasury, wallet_hash)
  let new = next_accrued(accrued_in, outflow, paid, fee_bps)
  and {
    accrued_out == new,
    new >= 0,
    new <= max_accrued,
  }
}
