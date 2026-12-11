use aiken/crypto.{ScriptHash}
use cardano/address.{Address, Script, VerificationKey, from_script}
use cardano/assets
use cardano/certificate.{
  AlwaysAbstain, Certificate, DelegateCredential, DelegateVote,
  RegisterCredential, UnregisterCredential,
}
use cardano/transaction.{
  Datum, DatumHash, InlineDatum, Input, NoDatum, Output, OutputReference,
  Transaction, placeholder,
}
use contracts_library/smart_wallet/types.{WalletDatum}
use protocol_fee

// Script hash of this protocol_fee instance (vault A) and of another vault's
// instance (vault B, with different parameters hence a different hash).
const own = #"11111111111111111111111111111111111111111111111111111111"

const own_b = #"66666666666666666666666666666666666666666666666666666666"

// Wallet (vault) script hashes; also the NFT policy of each vault.
const vault_a = #"22222222222222222222222222222222222222222222222222222222"

const vault_b = #"44444444444444444444444444444444444444444444444444444444"

const treasury_key = #"33333333333333333333333333333333333333333333333333333333"

const recipient_key =
  #"55555555555555555555555555555555555555555555555555555555"

const token = "vault"

const bps = 100

const max = 5_000_000

const tx_id =
  #"0000000000000000000000000000000000000000000000000000000000000000"

// ------------------------------------------------------------------ helpers

fn state(hash: ScriptHash, accrued: Data) -> Pairs<ScriptHash, Data> {
  [Pair(hash, accrued)]
}

fn a_state(accrued: Int) -> Pairs<ScriptHash, Data> {
  state(own, accrued)
}

fn vault_output(
  vault: ScriptHash,
  lovelace: Int,
  spenders: Pairs<ScriptHash, Data>,
) -> Output {
  Output {
    address: from_script(vault),
    value: assets.from_lovelace(lovelace) |> assets.add(vault, token, 1),
    datum: InlineDatum(WalletDatum { spenders, depositors: [] }),
    reference_script: None,
  }
}

fn input(ix: Int, output: Output) -> Input {
  Input {
    output_reference: OutputReference {
      transaction_id: tx_id,
      output_index: ix,
    },
    output,
  }
}

fn pay(key: ByteArray, lovelace: Int, datum: Datum) -> Output {
  Output {
    address: Address {
      payment_credential: VerificationKey(key),
      stake_credential: None,
    },
    value: assets.from_lovelace(lovelace),
    datum,
    reference_script: None,
  }
}

fn tag(hash: ByteArray) -> Datum {
  let d: Data = hash
  InlineDatum(d)
}

fn to_treasury(lovelace: Int, datum: Datum) -> Output {
  pay(treasury_key, lovelace, datum)
}

fn to_recipient(lovelace: Int) -> Output {
  pay(recipient_key, lovelace, NoDatum)
}

/// A vault-A spend: wallet goes from `in_lovelace` (state `accrued_in`) to
/// `out_lovelace` (state `accrued_out`), plus `extra` outputs.
fn spend_tx(
  in_lovelace: Int,
  accrued_in: Int,
  out_lovelace: Int,
  accrued_out: Int,
  extra: List<Output>,
) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [input(0, vault_output(vault_a, in_lovelace, a_state(accrued_in)))],
    outputs: [
      vault_output(vault_a, out_lovelace, a_state(accrued_out)),
      ..extra
    ],
  }
}

fn withdraw_as(vault: ScriptHash, own_hash: ScriptHash, tx: Transaction) -> Bool {
  protocol_fee.protocol_fee.withdraw(
    Script(vault),
    token,
    VerificationKey(treasury_key),
    bps,
    max,
    0,
    Script(own_hash),
    tx,
  )
}

fn withdraw(tx: Transaction) -> Bool {
  withdraw_as(vault_a, own, tx)
}

fn publish_with(
  fee_bps: Int,
  max_accrued: Int,
  certificate: Certificate,
  tx: Transaction,
) -> Bool {
  protocol_fee.protocol_fee.publish(
    Script(vault_a),
    token,
    VerificationKey(treasury_key),
    fee_bps,
    max_accrued,
    0,
    certificate,
    tx,
  )
}

fn register() -> Certificate {
  RegisterCredential { credential: Script(own), deposit: Never }
}

fn unregister() -> Certificate {
  UnregisterCredential { credential: Script(own), refund: Never }
}

fn register_tx(spenders: Pairs<ScriptHash, Data>) -> Transaction {
  Transaction {
    ..placeholder,
    outputs: [vault_output(vault_a, 10_000_000, spenders)],
  }
}

// ------------------------------------------------------- publish / register

test publish_accepts_valid_params_and_zero_state() {
  publish_with(bps, max, register(), register_tx(a_state(0)))
}

test publish_accepts_bps_bounds() {
  publish_with(1, max, register(), register_tx(a_state(0))) && publish_with(
    1000,
    max,
    register(),
    register_tx(a_state(0)),
  )
}

test publish_rejects_zero_bps() {
  !publish_with(0, max, register(), register_tx(a_state(0)))
}

test publish_rejects_bps_1001() {
  !publish_with(1001, max, register(), register_tx(a_state(0)))
}

test publish_rejects_zero_max_accrued() {
  !publish_with(bps, 0, register(), register_tx(a_state(0)))
}

test publish_rejects_nonzero_initial_state() {
  !publish_with(bps, max, register(), register_tx(a_state(1)))
}

test publish_rejects_negative_initial_state() {
  !publish_with(bps, max, register(), register_tx(a_state(-1)))
}

test publish_rejects_non_int_initial_state() {
  let bad: Data = #"00"
  !publish_with(bps, max, register(), register_tx(state(own, bad)))
}

test publish_fails_without_wallet_output() fail {
  publish_with(bps, max, register(), placeholder)
}

test publish_fails_when_not_listed_in_wallet() fail {
  publish_with(bps, max, register(), register_tx(state(own_b, 0)))
}

test publish_rejects_other_certificates() fail {
  publish_with(
    bps,
    max,
    DelegateCredential {
      credential: Script(own),
      delegate: DelegateVote(AlwaysAbstain),
    },
    register_tx(a_state(0)),
  )
}

// ----------------------------------------------------- publish / unregister

test unregister_accepted_when_leaving_wallet() {
  let tx = Transaction {
    ..placeholder,
    inputs: [input(0, vault_output(vault_a, 10_000_000, a_state(42)))],
    outputs: [vault_output(vault_a, 10_000_000, [])],
    certificates: [unregister()],
  }
  publish_with(bps, max, unregister(), tx)
}

test unregister_accepted_on_close() {
  let tx = Transaction {
    ..placeholder,
    inputs: [input(0, vault_output(vault_a, 10_000_000, a_state(42)))],
    outputs: [to_recipient(10_000_000)],
    certificates: [unregister()],
  }
  publish_with(bps, max, unregister(), tx)
}

test unregister_rejected_while_still_listed() {
  let tx = Transaction {
    ..placeholder,
    inputs: [input(0, vault_output(vault_a, 10_000_000, a_state(42)))],
    outputs: [vault_output(vault_a, 10_000_000, a_state(42))],
    certificates: [unregister()],
  }
  !publish_with(bps, max, unregister(), tx)
}

test unregister_rejected_out_of_band() fail {
  let tx = Transaction { ..placeholder, certificates: [unregister()] }
  publish_with(bps, max, unregister(), tx)
}

// ---------------------------------------------------------------- withdraw

test withdraw_accrues_ceil_charge_on_small_payout() {
  // 1 ADA payout at 1% -> 10_000 accrued.
  withdraw(
    spend_tx(100_000_000, 0, 99_000_000, 10_000, [to_recipient(1_000_000)]),
  )
}

test withdraw_rounds_up_non_divisible_payout() {
  // 1_000_001 * 100 / 10_000 = 10_000.01 -> 10_001.
  withdraw(
    spend_tx(100_000_000, 0, 98_999_999, 10_001, [to_recipient(1_000_001)]),
  )
}

test withdraw_rejects_rounded_down_state() {
  !withdraw(
    spend_tx(100_000_000, 0, 98_999_999, 10_000, [to_recipient(1_000_001)]),
  )
}

test withdraw_rejects_state_one_below() {
  !withdraw(
    spend_tx(100_000_000, 0, 99_000_000, 9_999, [to_recipient(1_000_000)]),
  )
}

test withdraw_rejects_state_one_above() {
  !withdraw(
    spend_tx(100_000_000, 0, 99_000_000, 10_001, [to_recipient(1_000_000)]),
  )
}

test withdraw_accumulates_on_existing_state() {
  withdraw(
    spend_tx(100_000_000, 7, 99_000_000, 10_007, [to_recipient(1_000_000)]),
  )
}

test withdraw_accepts_reaching_max_accrued() {
  withdraw(
    spend_tx(
      100_000_000,
      4_990_000,
      99_000_000,
      5_000_000,
      [to_recipient(1_000_000)],
    ),
  )
}

test withdraw_blocks_above_max_accrued() {
  !withdraw(
    spend_tx(
      100_000_000,
      4_990_001,
      99_000_000,
      5_000_001,
      [to_recipient(1_000_000)],
    ),
  )
}

test withdraw_zero_outflow_keeps_state() {
  withdraw(spend_tx(100_000_000, 1_234, 100_000_000, 1_234, []))
}

test withdraw_zero_outflow_cannot_reset_state() {
  !withdraw(spend_tx(100_000_000, 1_234, 100_000_000, 0, []))
}

test withdraw_settlement_with_tagged_output_reduces_accrued() {
  // 5 ADA settles the full debt; fee is charged on the 1 ADA payout only.
  withdraw(
    spend_tx(
      100_000_000,
      5_000_000,
      94_000_000,
      10_000,
      [to_recipient(1_000_000), to_treasury(5_000_000, tag(vault_a))],
    ),
  )
}

test withdraw_partial_settlement() {
  withdraw(
    spend_tx(
      100_000_000,
      5_000_000,
      97_000_000,
      3_010_000,
      [to_treasury(2_000_000, tag(vault_a)), to_recipient(1_000_000)],
    ),
  )
}

test withdraw_settlement_funded_outside_wallet() {
  // Wallet value unchanged; the agent pays the treasury from its own funds.
  withdraw(
    spend_tx(
      100_000_000,
      5_000_000,
      100_000_000,
      0,
      [to_treasury(5_000_000, tag(vault_a))],
    ),
  )
}

test withdraw_rejects_overpay_below_zero() {
  !withdraw(
    spend_tx(
      100_000_000,
      1_000,
      98_000_000,
      0,
      [to_treasury(2_000_000, tag(vault_a))],
    ),
  )
}

test withdraw_rejects_negative_output_state() {
  !withdraw(
    spend_tx(
      100_000_000,
      1_000,
      98_000_000,
      -1_999_000,
      [to_treasury(2_000_000, tag(vault_a))],
    ),
  )
}

test withdraw_untagged_treasury_output_does_not_settle() {
  !withdraw(
    spend_tx(
      100_000_000,
      1_000_000,
      99_000_000,
      0,
      [to_treasury(1_000_000, NoDatum)],
    ),
  )
}

test withdraw_untagged_treasury_output_is_charged_as_payout() {
  // Counts as an ordinary 1 ADA payout: +10_000, nothing settled.
  withdraw(
    spend_tx(
      100_000_000,
      1_000_000,
      99_000_000,
      1_010_000,
      [to_treasury(1_000_000, NoDatum)],
    ),
  )
}

test withdraw_other_vault_tag_does_not_settle() {
  !withdraw(
    spend_tx(
      100_000_000,
      1_000_000,
      99_000_000,
      0,
      [to_treasury(1_000_000, tag(vault_b))],
    ),
  )
}

test withdraw_datum_hash_tag_does_not_settle() {
  !withdraw(
    spend_tx(
      100_000_000,
      1_000_000,
      99_000_000,
      0,
      [to_treasury(1_000_000, DatumHash(vault_a))],
    ),
  )
}

test withdraw_non_bytearray_tag_does_not_settle() {
  let wrapped: Data = [vault_a]
  !withdraw(
    spend_tx(
      100_000_000,
      1_000_000,
      99_000_000,
      0,
      [to_treasury(1_000_000, InlineDatum(wrapped))],
    ),
  )
}

test withdraw_tag_at_non_treasury_does_not_settle() {
  !withdraw(
    spend_tx(
      100_000_000,
      1_000_000,
      99_000_000,
      0,
      [pay(recipient_key, 1_000_000, tag(vault_a))],
    ),
  )
}

test withdraw_ignores_nftless_output_at_wallet_address() {
  // Lovelace parked at the wallet address without the NFT is outflow.
  let parked = Output {
    address: from_script(vault_a),
    value: assets.from_lovelace(1_000_000),
    datum: NoDatum,
    reference_script: None,
  }
  !withdraw(spend_tx(100_000_000, 0, 99_000_000, 0, [parked])) && withdraw(
    spend_tx(100_000_000, 0, 99_000_000, 10_000, [parked]),
  )
}

test withdraw_fails_without_wallet_output() fail {
  let tx = Transaction {
    ..placeholder,
    inputs: [input(0, vault_output(vault_a, 10_000_000, a_state(0)))],
    outputs: [to_recipient(10_000_000)],
  }
  withdraw(tx)
}

test withdraw_fails_without_wallet_input() fail {
  let tx = Transaction {
    ..placeholder,
    outputs: [vault_output(vault_a, 10_000_000, a_state(0))],
  }
  withdraw(tx)
}

test withdraw_fails_on_non_int_output_state() fail {
  let bad: Data = #"00"
  let tx = Transaction {
    ..placeholder,
    inputs: [input(0, vault_output(vault_a, 10_000_000, a_state(0)))],
    outputs: [vault_output(vault_a, 10_000_000, state(own, bad))],
  }
  withdraw(tx)
}

test withdraw_fails_when_own_entry_missing() fail {
  let tx = Transaction {
    ..placeholder,
    inputs: [input(0, vault_output(vault_a, 10_000_000, state(own_b, 0)))],
    outputs: [vault_output(vault_a, 10_000_000, state(own_b, 0))],
  }
  withdraw(tx)
}

test withdraw_fails_for_vkey_account() fail {
  protocol_fee.protocol_fee.withdraw(
    Script(vault_a),
    token,
    VerificationKey(treasury_key),
    bps,
    max,
    0,
    VerificationKey(own),
    spend_tx(100_000_000, 0, 100_000_000, 0, []),
  )
}

// ---------------------------------------------------- double satisfaction

/// Vaults A and B are both spent; each owes 5 ADA. A pays 5 ADA to the
/// treasury tagged for A; B's value is unchanged and claims settlement too.
fn two_vault_tx(b_accrued_out: Int) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [
      input(0, vault_output(vault_a, 100_000_000, a_state(5_000_000))),
      input(1, vault_output(vault_b, 100_000_000, state(own_b, 5_000_000))),
    ],
    outputs: [
      vault_output(vault_a, 95_000_000, a_state(0)),
      vault_output(vault_b, 100_000_000, state(own_b, b_accrued_out)),
      to_treasury(5_000_000, tag(vault_a)),
    ],
  }
}

test double_satisfaction_tagged_vault_settles() {
  withdraw_as(vault_a, own, two_vault_tx(0))
}

test double_satisfaction_other_vault_cannot_reuse_output() {
  !withdraw_as(vault_b, own_b, two_vault_tx(0))
}

test double_satisfaction_other_vault_keeps_debt() {
  withdraw_as(vault_b, own_b, two_vault_tx(5_000_000))
}

test two_vaults_each_settle_with_own_tag() {
  let tx = Transaction {
    ..placeholder,
    inputs: [
      input(0, vault_output(vault_a, 100_000_000, a_state(5_000_000))),
      input(1, vault_output(vault_b, 100_000_000, state(own_b, 5_000_000))),
    ],
    outputs: [
      vault_output(vault_a, 95_000_000, a_state(0)),
      vault_output(vault_b, 95_000_000, state(own_b, 0)),
      to_treasury(5_000_000, tag(vault_a)),
      to_treasury(5_000_000, tag(vault_b)),
    ],
  }
  withdraw_as(vault_a, own, tx) && withdraw_as(vault_b, own_b, tx)
}

test other_vault_payout_not_charged_to_this_vault() {
  // B pays out 10 ADA; A's value is unchanged, so A's state must not move.
  let tx = Transaction {
    ..placeholder,
    inputs: [
      input(0, vault_output(vault_a, 100_000_000, a_state(0))),
      input(1, vault_output(vault_b, 100_000_000, state(own_b, 0))),
    ],
    outputs: [
      vault_output(vault_a, 100_000_000, a_state(0)),
      vault_output(vault_b, 90_000_000, state(own_b, 100_000)),
      to_recipient(10_000_000),
    ],
  }
  withdraw_as(vault_a, own, tx) && withdraw_as(vault_b, own_b, tx)
}
