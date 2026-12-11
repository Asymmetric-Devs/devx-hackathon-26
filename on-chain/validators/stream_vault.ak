use aiken/collection/dict
use aiken/collection/list
use aiken/interval.{Finite, is_entirely_after}
use cardano/address.{Address, Credential, Script}
use cardano/assets.{
  AssetName, Assets, PolicyId, ada_policy_id, add, from_asset, from_lovelace,
}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, find_input,
  placeholder,
}
use contracts_library/authorization
use contracts_library/vesting/linear
use contracts_library/vesting/types.{VestedAsset}
use helpers.{
  attacker_pkh, beneficiary_cred, beneficiary_pkh, employer_cred, employer_pkh,
  mock_input, mock_output_reference, test_settings_policy,
  test_settings_token_name, test_token_name, test_token_policy, test_vault_policy,
  treasury_cred, vault_address, vault_staked_address, with_settings,
}
use protocol_settings.{max_fee_bps}
use stream_types.{
  CancelEarly, CancelPayoutReceipt, Claim, CloseStreams, FeeReceipt, OpenEntry,
  OpenStreams, Recover, StreamDatum, StreamMintRedeemer, StreamSpendRedeemer,
  compute_protocol_fee, compute_stream_id, schedule_well_formed,
}

/// A stream UTxO may hold only ADA, its own stream identity NFT, and the
/// assets declared in `vesting`.
fn clean_stream_value(
  value: Assets,
  policy_id: PolicyId,
  stream_id: AssetName,
  vesting: List<VestedAsset>,
) -> Bool {
  list.all(
    assets.flatten(value),
    fn(entry) {
      let (policy, name, _) = entry
      policy == ada_policy_id || ( policy == policy_id && name == stream_id ) || list.any(
        vesting,
        fn(asset) { asset.policy == policy && asset.name == name },
      )
    },
  )
}

fn validate_open_entry(
  entry: OpenEntry,
  policy_id: PolicyId,
  tx: Transaction,
  fee_bps: Int,
  min_fee_lovelace: Int,
  treasury_credential: Credential,
) -> AssetName {
  expect list.any(tx.inputs, fn(i) { i.output_reference == entry.seed_utxo })
  let sid = compute_stream_id(entry.seed_utxo)

  expect Some(stream_out) = list.at(tx.outputs, entry.stream_out_ix)
  expect stream_out.address.payment_credential == Script(policy_id)
  expect stream_out.reference_script == None
  expect InlineDatum(raw_datum) = stream_out.datum
  expect datum: StreamDatum = raw_datum

  expect datum.stream_id == sid
  expect
    schedule_well_formed(
      datum.start_time,
      datum.cliff_time,
      datum.end_time,
      datum.recovery_time,
    )
  expect datum.vesting != []
  expect linear.bundle_well_formed(datum.vesting)
  expect list.all(datum.vesting, fn(a) { a.total > 0 })
  expect
    authorization.is_authorized(
      datum.employer,
      tx.extra_signatories,
      tx.withdrawals,
    )

  expect
    ( assets.tokens(stream_out.value, policy_id) |> dict.to_pairs() ) == [
      Pair(sid, 1),
    ]
  expect clean_stream_value(stream_out.value, policy_id, sid, datum.vesting)
  expect
    list.all(
      datum.vesting,
      fn(a) {
        assets.quantity_of(stream_out.value, a.policy, a.name) >= a.total
      },
    )

  let req_fee = compute_protocol_fee(datum.vesting, fee_bps, min_fee_lovelace)
  if req_fee > 0 {
    expect Some(fee_ix) = entry.fee_out_ix
    expect Some(fee_out) = list.at(tx.outputs, fee_ix)
    expect fee_out.address.payment_credential == treasury_credential
    expect fee_out.reference_script == None
    expect assets.lovelace_of(fee_out.value) >= req_fee
    expect InlineDatum(raw_fee) = fee_out.datum
    expect receipt: FeeReceipt = raw_fee
    expect receipt.stream_id == sid
    sid
  } else {
    sid
  }
}

fn validate_claim(
  datum: StreamDatum,
  own_input: Output,
  own_policy: PolicyId,
  cont_out_ix: Option<Int>,
  tx: Transaction,
) -> Bool {
  // Non-custodial guarantee: Claim intentionally never checks pause_protocol.
  expect
    authorization.is_authorized(
      datum.beneficiary,
      tx.extra_signatories,
      tx.withdrawals,
    )

  expect Finite(now) = tx.validity_range.lower_bound.bound_type
  expect now >= datum.cliff_time

  if now >= datum.end_time {
    expect cont_out_ix == None
    assets.quantity_of(tx.mint, own_policy, datum.stream_id) == -1
  } else {
    expect Some(c_ix) = cont_out_ix
    expect Some(cont_out) = list.at(tx.outputs, c_ix)
    expect cont_out.address == own_input.address
    expect cont_out.datum == own_input.datum
    expect cont_out.reference_script == None
    expect
      ( assets.tokens(cont_out.value, own_policy) |> dict.to_pairs() ) == [
        Pair(datum.stream_id, 1),
      ]
    expect assets.quantity_of(tx.mint, own_policy, datum.stream_id) == 0
    expect clean_stream_value(cont_out.value, own_policy, datum.stream_id, datum.vesting)
    list.all(
      datum.vesting,
      fn(a) {
        let required =
          a.total - linear.vested_quantity(
            a.total,
            datum.start_time,
            datum.end_time,
            now,
          )
        assets.quantity_of(cont_out.value, a.policy, a.name) >= required
      },
    )
  }
}

fn validate_cancel_early(
  datum: StreamDatum,
  own_input: Output,
  own_policy: PolicyId,
  payout_out_ix: Option<Int>,
  tx: Transaction,
) -> Bool {
  expect datum.cancellable
  expect
    authorization.is_authorized(
      datum.employer,
      tx.extra_signatories,
      tx.withdrawals,
    )

  // Upper bound prevents an employer from backdating the tx to steal accrued wages.
  expect Finite(cancel_time) = tx.validity_range.upper_bound.bound_type
  expect cancel_time < datum.end_time
  expect assets.quantity_of(tx.mint, own_policy, datum.stream_id) == -1

  let owed_assets =
    list.filter_map(
      datum.vesting,
      fn(a) {
        let owed =
          if cancel_time < datum.cliff_time {
            0
          } else {
            let unvested =
              a.total - linear.vested_quantity(
                a.total,
                datum.start_time,
                datum.end_time,
                cancel_time,
              )
            let current = assets.quantity_of(own_input.value, a.policy, a.name)
            if current > unvested {
              current - unvested
            } else {
              0
            }
          }
        if owed > 0 {
          Some((a, owed))
        } else {
          None
        }
      },
    )

  when owed_assets is {
    [] -> True
    _ -> {
      expect Some(p_ix) = payout_out_ix
      expect Some(payout_out) = list.at(tx.outputs, p_ix)
      expect payout_out.address.payment_credential == datum.beneficiary
      expect payout_out.reference_script == None
      expect InlineDatum(raw_receipt) = payout_out.datum
      expect receipt: CancelPayoutReceipt = raw_receipt
      expect receipt.stream_id == datum.stream_id
      list.all(
        owed_assets,
        fn(pair) {
          let (asset, owed) = pair
          assets.quantity_of(payout_out.value, asset.policy, asset.name) >= owed
        },
      )
    }
  }
}

/// Multivalidator managing continuous stream creation (mint) and settlement
/// (spend: Claim, CancelEarly, Recover) under a single shared policy and address.
validator stream_vault(settings_policy: PolicyId, settings_token_name: AssetName) {
  mint(rdmr: StreamMintRedeemer, policy_id: PolicyId, tx: Transaction) {
    when rdmr is {
      OpenStreams { entries } -> {
        expect entries != []
        let settings =
          protocol_settings.read(tx, settings_policy, settings_token_name)
        expect !settings.pause_protocol
        expect settings.fee_bps >= 0 && settings.fee_bps <= max_fee_bps
        expect settings.min_fee_lovelace >= 0

        let sids =
          list.map(
            entries,
            fn(entry) {
              validate_open_entry(
                entry,
                policy_id,
                tx,
                settings.fee_bps,
                settings.min_fee_lovelace,
                settings.treasury_credential,
              )
            },
          )

        expect list.length(list.unique(sids)) == list.length(entries)
        let minted_pairs = assets.tokens(tx.mint, policy_id) |> dict.to_pairs()
        expect list.length(minted_pairs) == list.length(entries)
        list.all(sids, fn(sid) { assets.quantity_of(tx.mint, policy_id, sid) == 1 })
      }
      CloseStreams -> {
        let burned_pairs = assets.tokens(tx.mint, policy_id) |> dict.to_pairs()
        burned_pairs != [] && list.all(
          burned_pairs,
          fn(pair) { pair.2nd == -1 },
        )
      }
    }
  }

  spend(
    datum_opt: Option<StreamDatum>,
    rdmr: StreamSpendRedeemer,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(datum) = datum_opt
    expect Some(own_input) = find_input(tx.inputs, own_ref)
    expect Script(own_policy) = own_input.output.address.payment_credential
    expect InlineDatum(_) = own_input.output.datum
    expect
      assets.quantity_of(own_input.output.value, own_policy, datum.stream_id) == 1
    expect
      schedule_well_formed(
        datum.start_time,
        datum.cliff_time,
        datum.end_time,
        datum.recovery_time,
      )
    expect datum.vesting != []
    expect linear.bundle_well_formed(datum.vesting)
    expect list.all(datum.vesting, fn(a) { a.total > 0 })

    when rdmr is {
      Claim { cont_out_ix } ->
        validate_claim(datum, own_input.output, own_policy, cont_out_ix, tx)
      CancelEarly { payout_out_ix } ->
        validate_cancel_early(
          datum,
          own_input.output,
          own_policy,
          payout_out_ix,
          tx,
        )
      Recover -> {
        expect
          authorization.is_authorized(
            datum.employer,
            tx.extra_signatories,
            tx.withdrawals,
          )
        expect is_entirely_after(tx.validity_range, datum.recovery_time)
        assets.quantity_of(tx.mint, own_policy, datum.stream_id) == -1
      }
    }
  }

  else(_) {
    fail
  }
}

// -----------------------------------------------------------------------------
// Unit & Adversarial Tests
// -----------------------------------------------------------------------------

const t_start = 1_000_000

const t_cliff = 1_020_000

const t_end = 1_100_000

const t_recovery = 1_200_000

const total_ada = 100_000_000

fn ada_bundle(total: Int) -> List<VestedAsset> {
  [VestedAsset { policy: ada_policy_id, name: "", total }]
}

fn make_datum(
  seed_ref: OutputReference,
  cancellable: Bool,
  cliff: Int,
  vesting: List<VestedAsset>,
) -> StreamDatum {
  StreamDatum {
    stream_id: compute_stream_id(seed_ref),
    employer: employer_cred(),
    beneficiary: beneficiary_cred(),
    vesting,
    start_time: t_start,
    cliff_time: cliff,
    end_time: t_end,
    recovery_time: t_recovery,
    cancellable,
  }
}

fn stream_output(datum: StreamDatum, value: Assets) -> Output {
  Output {
    address: vault_staked_address(),
    value: value |> add(test_vault_policy, datum.stream_id, 1),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

fn fee_output(sid: AssetName, lovelace: Int) -> Output {
  Output {
    address: Address {
      payment_credential: treasury_cred(),
      stake_credential: None,
    },
    value: from_lovelace(lovelace),
    datum: InlineDatum(FeeReceipt { stream_id: sid }),
    reference_script: None,
  }
}

fn payout_output(sid: AssetName, value: Assets) -> Output {
  Output {
    address: Address {
      payment_credential: beneficiary_cred(),
      stake_credential: None,
    },
    value,
    datum: InlineDatum(CancelPayoutReceipt { stream_id: sid }),
    reference_script: None,
  }
}

fn run_mint(rdmr: StreamMintRedeemer, tx: Transaction) -> Bool {
  stream_vault.mint(
    test_settings_policy,
    test_settings_token_name,
    rdmr,
    test_vault_policy,
    tx,
  )
}

fn run_spend(
  datum: StreamDatum,
  rdmr: StreamSpendRedeemer,
  own_ref: OutputReference,
  tx: Transaction,
) -> Bool {
  stream_vault.spend(
    test_settings_policy,
    test_settings_token_name,
    Some(datum),
    rdmr,
    own_ref,
    tx,
  )
}

// --- OpenStreams Tests ---

test success_open_single_stream() {
  let seed = mock_output_reference(0)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(seed)],
      outputs: [
        stream_output(datum, from_lovelace(total_ada)),
        fee_output(datum.stream_id, 1_500_000),
      ],
      mint: from_asset(test_vault_policy, datum.stream_id, 1),
      extra_signatories: [employer_pkh],
    }
      |> with_settings(False, 40, 1_500_000)
  run_mint(
    OpenStreams {
      entries: [
        OpenEntry {
          seed_utxo: seed,
          stream_out_ix: 0,
          fee_out_ix: Some(1),
        },
      ],
    },
    tx,
  )
}

test success_open_batch_two_streams() {
  let seed1 = mock_output_reference(0)
  let seed2 = mock_output_reference(1)
  let d1 = make_datum(seed1, True, t_start, ada_bundle(total_ada))
  let d2 = make_datum(seed2, False, t_cliff, ada_bundle(500_000_000))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(seed1), mock_input(seed2)],
      outputs: [
        stream_output(d1, from_lovelace(total_ada)),
        fee_output(d1.stream_id, 1_500_000),
        stream_output(d2, from_lovelace(500_000_000)),
        fee_output(d2.stream_id, 2_000_000),
      ],
      mint: from_asset(test_vault_policy, d1.stream_id, 1)
        |> add(test_vault_policy, d2.stream_id, 1),
      extra_signatories: [employer_pkh],
    }
      |> with_settings(False, 40, 1_500_000)
  run_mint(
    OpenStreams {
      entries: [
        OpenEntry { seed_utxo: seed1, stream_out_ix: 0, fee_out_ix: Some(1) },
        OpenEntry { seed_utxo: seed2, stream_out_ix: 2, fee_out_ix: Some(3) },
      ],
    },
    tx,
  )
}

test fail_open_batch_fee_double_satisfaction() fail {
  let seed1 = mock_output_reference(0)
  let seed2 = mock_output_reference(1)
  let d1 = make_datum(seed1, True, t_start, ada_bundle(total_ada))
  let d2 = make_datum(seed2, True, t_start, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(seed1), mock_input(seed2)],
      outputs: [
        stream_output(d1, from_lovelace(total_ada)),
        stream_output(d2, from_lovelace(total_ada)),
        fee_output(d1.stream_id, 3_000_000),
      ],
      mint: from_asset(test_vault_policy, d1.stream_id, 1)
        |> add(test_vault_policy, d2.stream_id, 1),
      extra_signatories: [employer_pkh],
    }
      |> with_settings(False, 40, 1_500_000)
  run_mint(
    OpenStreams {
      entries: [
        OpenEntry { seed_utxo: seed1, stream_out_ix: 0, fee_out_ix: Some(2) },
        OpenEntry { seed_utxo: seed2, stream_out_ix: 1, fee_out_ix: Some(2) },
      ],
    },
    tx,
  )
}

test fail_open_when_paused() fail {
  let seed = mock_output_reference(0)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(seed)],
      outputs: [
        stream_output(datum, from_lovelace(total_ada)),
        fee_output(datum.stream_id, 1_500_000),
      ],
      mint: from_asset(test_vault_policy, datum.stream_id, 1),
      extra_signatories: [employer_pkh],
    }
      |> with_settings(True, 40, 1_500_000)
  run_mint(
    OpenStreams {
      entries: [
        OpenEntry { seed_utxo: seed, stream_out_ix: 0, fee_out_ix: Some(1) },
      ],
    },
    tx,
  )
}

test fail_open_insufficient_fee() fail {
  let seed = mock_output_reference(0)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(seed)],
      outputs: [
        stream_output(datum, from_lovelace(total_ada)),
        fee_output(datum.stream_id, 1_000_000),
      ],
      mint: from_asset(test_vault_policy, datum.stream_id, 1),
      extra_signatories: [employer_pkh],
    }
      |> with_settings(False, 40, 1_500_000)
  run_mint(
    OpenStreams {
      entries: [
        OpenEntry { seed_utxo: seed, stream_out_ix: 0, fee_out_ix: Some(1) },
      ],
    },
    tx,
  )
}

test fail_open_wrong_treasury_address() fail {
  let seed = mock_output_reference(0)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let bad_fee =
    Output {
      address: address.from_verification_key(attacker_pkh),
      value: from_lovelace(1_500_000),
      datum: InlineDatum(FeeReceipt { stream_id: datum.stream_id }),
      reference_script: None,
    }
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(seed)],
      outputs: [stream_output(datum, from_lovelace(total_ada)), bad_fee],
      mint: from_asset(test_vault_policy, datum.stream_id, 1),
      extra_signatories: [employer_pkh],
    }
      |> with_settings(False, 40, 1_500_000)
  run_mint(
    OpenStreams {
      entries: [
        OpenEntry { seed_utxo: seed, stream_out_ix: 0, fee_out_ix: Some(1) },
      ],
    },
    tx,
  )
}

test fail_open_invalid_schedule() fail {
  let seed = mock_output_reference(0)
  let bad_datum =
    StreamDatum {
      ..make_datum(seed, True, t_cliff, ada_bundle(total_ada)),
      start_time: t_end,
    }
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(seed)],
      outputs: [
        stream_output(bad_datum, from_lovelace(total_ada)),
        fee_output(bad_datum.stream_id, 1_500_000),
      ],
      mint: from_asset(test_vault_policy, bad_datum.stream_id, 1),
      extra_signatories: [employer_pkh],
    }
      |> with_settings(False, 40, 1_500_000)
  run_mint(
    OpenStreams {
      entries: [
        OpenEntry { seed_utxo: seed, stream_out_ix: 0, fee_out_ix: Some(1) },
      ],
    },
    tx,
  )
}

test fail_open_mint_inflation() fail {
  let seed = mock_output_reference(0)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(seed)],
      outputs: [
        stream_output(datum, from_lovelace(total_ada)),
        fee_output(datum.stream_id, 1_500_000),
      ],
      mint: from_asset(test_vault_policy, datum.stream_id, 2),
      extra_signatories: [employer_pkh],
    }
      |> with_settings(False, 40, 1_500_000)
  run_mint(
    OpenStreams {
      entries: [
        OpenEntry { seed_utxo: seed, stream_out_ix: 0, fee_out_ix: Some(1) },
      ],
    },
    tx,
  )
}

test fail_close_streams_mint_positive() fail {
  let seed = mock_output_reference(0)
  let sid = compute_stream_id(seed)
  let tx =
    Transaction {
      ..placeholder,
      mint: from_asset(test_vault_policy, sid, 1),
    }
  run_mint(CloseStreams, tx)
}

// --- Claim Tests ---

fn stream_input(
  ref: OutputReference,
  datum: StreamDatum,
  value: Assets,
) -> Input {
  Input { output_reference: ref, output: stream_output(datum, value) }
}

test success_partial_claim_and_even_when_paused() {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let now = 1_050_000 // 50% vested = 50 ADA; remaining = 50 ADA
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [stream_output(datum, from_lovelace(50_000_000))],
      validity_range: interval.after(now),
      extra_signatories: [beneficiary_pkh],
    }
      |> with_settings(True, 40, 1_500_000)
  run_spend(datum, Claim { cont_out_ix: Some(0) }, own_ref, tx)
}

test success_full_claim_after_end_burns_nft() {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [
        Output {
          address: Address {
            payment_credential: beneficiary_cred(),
            stake_credential: None,
          },
          value: from_lovelace(total_ada),
          datum: NoDatum,
          reference_script: None,
        },
      ],
      mint: from_asset(test_vault_policy, datum.stream_id, -1),
      validity_range: interval.after(t_end),
      extra_signatories: [beneficiary_pkh],
    }
  run_spend(datum, Claim { cont_out_ix: None }, own_ref, tx) && run_mint(
    CloseStreams,
    tx,
  )
}

test success_native_token_partial_claim() {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let bundle = [VestedAsset { policy: test_token_policy, name: test_token_name, total: 1000 }]
  let datum = make_datum(seed, True, t_cliff, bundle)
  let init_val =
    from_lovelace(2_000_000) |> add(test_token_policy, test_token_name, 1000)
  let cont_val =
    from_lovelace(2_000_000) |> add(test_token_policy, test_token_name, 500)
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, init_val)],
      outputs: [stream_output(datum, cont_val)],
      validity_range: interval.after(1_050_000),
      extra_signatories: [beneficiary_pkh],
    }
  run_spend(datum, Claim { cont_out_ix: Some(0) }, own_ref, tx)
}

test fail_claim_before_cliff() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [stream_output(datum, from_lovelace(90_000_000))],
      validity_range: interval.after(1_010_000),
      extra_signatories: [beneficiary_pkh],
    }
  run_spend(datum, Claim { cont_out_ix: Some(0) }, own_ref, tx)
}

test fail_claim_infinite_lower_bound() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [stream_output(datum, from_lovelace(50_000_000))],
      validity_range: interval.before(t_end),
      extra_signatories: [beneficiary_pkh],
    }
  run_spend(datum, Claim { cont_out_ix: Some(0) }, own_ref, tx)
}

test fail_claim_over_withdrawal() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [stream_output(datum, from_lovelace(49_999_999))],
      validity_range: interval.after(1_050_000),
      extra_signatories: [beneficiary_pkh],
    }
  run_spend(datum, Claim { cont_out_ix: Some(0) }, own_ref, tx)
}

test fail_claim_stake_credential_hijack() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let hijacked_out =
    Output {
      address: vault_address(), // dropped stake credential!
      value: from_lovelace(50_000_000) |> add(test_vault_policy, datum.stream_id, 1),
      datum: InlineDatum(datum),
      reference_script: None,
    }
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [hijacked_out],
      validity_range: interval.after(1_050_000),
      extra_signatories: [beneficiary_pkh],
    }
  run_spend(datum, Claim { cont_out_ix: Some(0) }, own_ref, tx)
}

test fail_claim_wrong_signer() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [stream_output(datum, from_lovelace(50_000_000))],
      validity_range: interval.after(1_050_000),
      extra_signatories: [attacker_pkh],
    }
  run_spend(datum, Claim { cont_out_ix: Some(0) }, own_ref, tx)
}

// --- CancelEarly Tests ---

test success_cancel_early_before_cliff_zero_owed() {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      mint: from_asset(test_vault_policy, datum.stream_id, -1),
      validity_range: interval.between(1_005_000, 1_010_000),
      extra_signatories: [employer_pkh],
    }
  run_spend(datum, CancelEarly { payout_out_ix: None }, own_ref, tx)
}

test success_cancel_early_midstream_after_partial_claim() {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  // Beneficiary already claimed 25 ADA (current = 75 ADA).
  // Cancel upper bound = 1_060_000 -> 60% vested -> unvested = 40 ADA -> owed = 35 ADA.
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(75_000_000))],
      outputs: [payout_output(datum.stream_id, from_lovelace(35_000_000))],
      mint: from_asset(test_vault_policy, datum.stream_id, -1),
      validity_range: interval.between(1_055_000, 1_060_000),
      extra_signatories: [employer_pkh],
    }
  run_spend(datum, CancelEarly { payout_out_ix: Some(0) }, own_ref, tx) && run_mint(
    CloseStreams,
    tx,
  )
}

test fail_cancel_early_batch_double_satisfaction() fail {
  let seed1 = mock_output_reference(0)
  let seed2 = mock_output_reference(1)
  let ref1 = mock_output_reference(5)
  let ref2 = mock_output_reference(6)
  let d1 = make_datum(seed1, True, t_start, ada_bundle(total_ada))
  let d2 = make_datum(seed2, True, t_start, ada_bundle(total_ada))
  // One shared payout output tagged only with d1.stream_id cannot satisfy d2!
  let tx =
    Transaction {
      ..placeholder,
      inputs: [
        stream_input(ref1, d1, from_lovelace(total_ada)),
        stream_input(ref2, d2, from_lovelace(total_ada)),
      ],
      outputs: [payout_output(d1.stream_id, from_lovelace(100_000_000))],
      mint: from_asset(test_vault_policy, d1.stream_id, -1)
        |> add(test_vault_policy, d2.stream_id, -1),
      validity_range: interval.between(1_045_000, 1_050_000),
      extra_signatories: [employer_pkh],
    }
  run_spend(d1, CancelEarly { payout_out_ix: Some(0) }, ref1, tx) && run_spend(
    d2,
    CancelEarly { payout_out_ix: Some(0) },
    ref2,
    tx,
  )
}

test fail_cancel_early_infinite_upper_bound() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      mint: from_asset(test_vault_policy, datum.stream_id, -1),
      validity_range: interval.after(1_005_000),
      extra_signatories: [employer_pkh],
    }
  run_spend(datum, CancelEarly { payout_out_ix: None }, own_ref, tx)
}

test fail_cancel_early_irrevocable_stream() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, False, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [payout_output(datum.stream_id, from_lovelace(50_000_000))],
      mint: from_asset(test_vault_policy, datum.stream_id, -1),
      validity_range: interval.between(1_045_000, 1_050_000),
      extra_signatories: [employer_pkh],
    }
  run_spend(datum, CancelEarly { payout_out_ix: Some(0) }, own_ref, tx)
}

test fail_cancel_early_underpaid_beneficiary() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [payout_output(datum.stream_id, from_lovelace(49_999_999))],
      mint: from_asset(test_vault_policy, datum.stream_id, -1),
      validity_range: interval.between(1_045_000, 1_050_000),
      extra_signatories: [employer_pkh],
    }
  run_spend(datum, CancelEarly { payout_out_ix: Some(0) }, own_ref, tx)
}

test fail_cancel_early_after_end_time() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, True, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      outputs: [payout_output(datum.stream_id, from_lovelace(total_ada))],
      mint: from_asset(test_vault_policy, datum.stream_id, -1),
      validity_range: interval.between(1_095_000, t_end),
      extra_signatories: [employer_pkh],
    }
  run_spend(datum, CancelEarly { payout_out_ix: Some(0) }, own_ref, tx)
}

// --- Recover Tests ---

test success_recover_after_recovery_time() {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, False, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      mint: from_asset(test_vault_policy, datum.stream_id, -1),
      validity_range: interval.entirely_after(t_recovery),
      extra_signatories: [employer_pkh],
    }
  run_spend(datum, Recover, own_ref, tx) && run_mint(CloseStreams, tx)
}

test fail_recover_before_recovery_time() fail {
  let seed = mock_output_reference(0)
  let own_ref = mock_output_reference(5)
  let datum = make_datum(seed, False, t_cliff, ada_bundle(total_ada))
  let tx =
    Transaction {
      ..placeholder,
      inputs: [stream_input(own_ref, datum, from_lovelace(total_ada))],
      mint: from_asset(test_vault_policy, datum.stream_id, -1),
      validity_range: interval.entirely_after(t_end),
      extra_signatories: [employer_pkh],
    }
  run_spend(datum, Recover, own_ref, tx)
}
