//// AgentVault `protocol_fee`: a delegated withdraw-0 spender of the vault's
//// smart wallet. Every spend accrues `fee_bps` of the payout into the
//// script's own `Int` state (`accrued`); once the next payment would push it
//// past `max_accrued`, the spend must settle it with a treasury output tagged
//// with the vault's hash. See `spec/agentvault.md` § "Validator: protocol_fee".

use agentvault/protocol_fee_logic.{params_valid, spend_valid}
use cardano/address.{Credential, Script}
use cardano/assets.{AssetName, Lovelace}
use cardano/certificate.{Certificate}
use cardano/transaction.{Transaction}
use contracts_library/smart_wallet/withdrawal

validator protocol_fee(
  wallet: Credential,
  wallet_token_name: AssetName,
  treasury: Credential,
  fee_bps: Int,
  max_accrued: Lovelace,
) {
  /// Register: valid parameters and initial state `0`. Unregister: only when
  /// leaving the wallet or re-registered in the same transaction.
  publish(_redeemer: Data, certificate: Certificate, self: Transaction) {
    withdrawal.reference_publish(
      certificate,
      self,
      wallet,
      wallet_token_name,
      withdrawal.Spender,
      fn(d) {
        let zero: Data = 0
        params_valid(fee_bps, max_accrued) && d == zero
      },
    )
  }

  /// Every vault spend: the wallet output holds exactly the next `accrued`,
  /// within `0..=max_accrued`.
  withdraw(_redeemer: Data, account: Credential, self: Transaction) {
    expect Script(own_hash) = account
    spend_valid(
      self,
      wallet,
      wallet_token_name,
      own_hash,
      treasury,
      fee_bps,
      max_accrued,
    )
  }

  else(_) {
    fail
  }
}
