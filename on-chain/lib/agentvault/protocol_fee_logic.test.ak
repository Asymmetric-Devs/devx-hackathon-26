use agentvault/protocol_fee_logic.{
  charge, next_accrued, params_valid, tagged_paid,
}
use cardano/address.{Address, Script, VerificationKey, from_script}
use cardano/assets
use cardano/transaction.{DatumHash, InlineDatum, NoDatum, Output}

const vault = #"22222222222222222222222222222222222222222222222222222222"

const other_vault = #"44444444444444444444444444444444444444444444444444444444"

const treasury_key = #"33333333333333333333333333333333333333333333333333333333"

const stranger_key = #"55555555555555555555555555555555555555555555555555555555"

fn pay(key: ByteArray, lovelace: Int, datum) -> Output {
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

fn tag(hash: ByteArray) {
  let d: Data = hash
  InlineDatum(d)
}

// ------------------------------------------------------------ params_valid

test params_accept_bounds() {
  params_valid(1, 1) && params_valid(1000, 1) && params_valid(100, 5_000_000)
}

test params_reject_zero_bps() {
  !params_valid(0, 5_000_000)
}

test params_reject_negative_bps() {
  !params_valid(-1, 5_000_000)
}

test params_reject_bps_above_1000() {
  !params_valid(1001, 5_000_000)
}

test params_reject_zero_or_negative_max_accrued() {
  !params_valid(100, 0) && !params_valid(100, -1)
}

// ------------------------------------------------------------------ charge

test charge_exact_when_divisible() {
  charge(1_000_000, 100) == 10_000
}

test charge_rounds_up_when_not_divisible() {
  charge(1_000_001, 100) == 10_001
}

test charge_rounds_up_smallest_amounts() {
  charge(1, 1) == 1 && charge(9_999, 1) == 1 && charge(10_000, 1) == 1 && charge(
    10_001,
    1,
  ) == 2
}

test charge_zero_base_is_zero() {
  charge(0, 1000) == 0
}

test charge_max_rate() {
  charge(1_000_000, 1000) == 100_000
}

// ------------------------------------------------------------- tagged_paid

test tagged_paid_empty_is_zero() {
  tagged_paid([], VerificationKey(treasury_key), vault) == 0
}

test tagged_paid_counts_only_own_tag_at_treasury() {
  let outputs = [
    pay(treasury_key, 3_000_000, tag(vault)),
    pay(treasury_key, 1_000_000, NoDatum),
    pay(treasury_key, 2_000_000, tag(other_vault)),
    pay(stranger_key, 4_000_000, tag(vault)),
    pay(treasury_key, 5_000_000, DatumHash(vault)),
    pay(treasury_key, 6_000_000, InlineDatum(42)),
    pay(treasury_key, 700_000, tag(vault)),
  ]
  tagged_paid(outputs, VerificationKey(treasury_key), vault) == 3_700_000
}

test tagged_paid_ignores_list_wrapped_tag() {
  let wrapped: Data = [vault]
  let outputs = [pay(treasury_key, 3_000_000, InlineDatum(wrapped))]
  tagged_paid(outputs, VerificationKey(treasury_key), vault) == 0
}

test tagged_paid_script_treasury() {
  let out = Output {
    address: from_script(treasury_key),
    value: assets.from_lovelace(2_000_000),
    datum: tag(vault),
    reference_script: None,
  }
  tagged_paid([out], Script(treasury_key), vault) == 2_000_000 && tagged_paid(
    [out],
    VerificationKey(treasury_key),
    vault,
  ) == 0
}

// ------------------------------------------------------------ next_accrued

test next_accrues_charge_on_payout() {
  next_accrued(0, 1_000_000, 0, 100) == 10_000
}

test next_excludes_settlement_from_base() {
  // outflow 6 ADA = 1 ADA payout + 5 ADA settlement; fee only on the payout.
  next_accrued(5_000_000, 6_000_000, 5_000_000, 100) == 10_000
}

test next_settlement_from_outside_funds() {
  next_accrued(5_000_000, 0, 5_000_000, 100) == 0
}

test next_overpay_goes_negative() {
  next_accrued(1_000, 2_000_000, 2_000_000, 100) == -1_999_000
}

test next_zero_outflow_keeps_state() {
  next_accrued(1_234, 0, 0, 100) == 1_234
}
