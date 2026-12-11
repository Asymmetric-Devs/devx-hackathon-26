use aiken/collection/list
use aiken/crypto.{ScriptHash}
use cardano/address.{Address, Credential, Script, VerificationKey}
use cardano/assets.{AssetName, Assets, PolicyId, ada_policy_id, add, from_lovelace}
use cardano/certificate.{Certificate, RegisterCredential, UnregisterCredential}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/smart_wallet/checks.{sum_at_credential}
use contracts_library/smart_wallet/types.{WalletDatum}
use contracts_library/smart_wallet/withdrawal.{
  Spender, reference_publish, reference_withdraw, stateless_data_valid,
}
use contracts_library/smart_wallet/withdrawal_scripts/hidden_outflow_logic.{
  no_hidden_outflows,
}
use helpers.{
  attacker_pkh, mock_output_reference, test_settings_policy,
  test_settings_token_name, test_token_name, test_token_policy, test_vault_policy,
  treasury_cred, with_settings,
}
use protocol_settings

fn max_zero(x: Int) -> Int {
  if x > 0 {
    x
  } else {
    0
  }
}

fn sum_by_payment_credential(
  outputs: List<Output>,
  cred: Credential,
) -> Assets {
  list.foldl(
    outputs,
    assets.zero,
    fn(output, acc) {
      if output.address.payment_credential == cred {
        assets.merge(acc, output.value)
      } else {
        acc
      }
    },
  )
}

/// Ensures every net asset outflow from the Smart Wallet goes exclusively to
/// `stream_vault`, the protocol fee `treasury_credential`, or transaction fees.
pub fn check_payroll_only_outflow(
  tx: Transaction,
  wallet: Credential,
  wallet_token_name: AssetName,
  stream_vault_hash: ScriptHash,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> Bool {
  expect no_hidden_outflows(tx)
  let settings = protocol_settings.read(tx, settings_policy, settings_token_name)

  let in_outputs = list.map(tx.inputs, fn(i) { i.output })
  let wallet_in = sum_at_credential(in_outputs, wallet, wallet_token_name)
  let wallet_out = sum_at_credential(tx.outputs, wallet, wallet_token_name)

  let vault_cred = Script(stream_vault_hash)
  let vault_in = sum_by_payment_credential(in_outputs, vault_cred)
  let vault_out = sum_by_payment_credential(tx.outputs, vault_cred)

  let treasury_in =
    sum_by_payment_credential(in_outputs, settings.treasury_credential)
  let treasury_out =
    sum_by_payment_credential(tx.outputs, settings.treasury_credential)

  let net_wallet_ada_out =
    max_zero(assets.lovelace_of(wallet_in) - assets.lovelace_of(wallet_out))
  let net_vault_ada_in =
    max_zero(assets.lovelace_of(vault_out) - assets.lovelace_of(vault_in))
  let net_treasury_ada_in =
    max_zero(assets.lovelace_of(treasury_out) - assets.lovelace_of(treasury_in))

  let ada_conserved =
    net_wallet_ada_out <= net_vault_ada_in + net_treasury_ada_in + tx.fee

  let mutates_vault_token =
    list.any(
      assets.flatten(wallet_in),
      fn(entry) {
        let (policy, name, in_qty) = entry
        if policy == ada_policy_id {
          False
        } else {
          let out_qty = assets.quantity_of(wallet_out, policy, name)
          in_qty > out_qty && assets.quantity_of(vault_out, policy, name) > assets.quantity_of(
            vault_in,
            policy,
            name,
          )
        }
      },
    )

  let non_vacuous = net_vault_ada_in > 0 || mutates_vault_token

  let tokens_conserved =
    list.all(
      assets.flatten(wallet_in),
      fn(entry) {
        let (policy, name, in_qty) = entry
        if policy == ada_policy_id {
          True
        } else {
          let out_qty = assets.quantity_of(wallet_out, policy, name)
          if in_qty > out_qty {
            let net_token_out = in_qty - out_qty
            let net_vault_token_in =
              max_zero(
                assets.quantity_of(vault_out, policy, name) - assets.quantity_of(
                  vault_in,
                  policy,
                  name,
                ),
              )
            net_token_out <= net_vault_token_in
          } else {
            True
          }
        }
      },
    )

  non_vacuous && ada_conserved && tokens_conserved
}

/// Delegated withdraw-0 Smart Wallet spender restricting treasury outflows to
/// CardanoStream vaults and protocol fee receipts.
validator payroll_guard(
  wallet: Credential,
  wallet_token_name: AssetName,
  stream_vault_hash: ScriptHash,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) {
  publish(_redeemer: Data, certificate: Certificate, tx: Transaction) {
    reference_publish(
      certificate,
      tx,
      wallet,
      wallet_token_name,
      Spender,
      stateless_data_valid,
    )
  }

  withdraw(_redeemer: Data, account: Credential, tx: Transaction) {
    expect Script(own_hash) = account
    reference_withdraw(
      tx,
      wallet,
      wallet_token_name,
      own_hash,
      Spender,
      fn(t) {
        check_payroll_only_outflow(
          t,
          wallet,
          wallet_token_name,
          stream_vault_hash,
          settings_policy,
          settings_token_name,
        )
      },
    )
  }

  else(_) {
    fail
  }
}

// -----------------------------------------------------------------------------
// Unit & Adversarial Tests
// -----------------------------------------------------------------------------

const wallet_hash: ScriptHash =
  #"44444444444444444444444444444444444444444444444444444444"

const wallet_token_name: AssetName = "treasury"

const guard_hash: ScriptHash =
  #"55555555555555555555555555555555555555555555555555555555"

fn wallet_cred() -> Credential {
  Script(wallet_hash)
}

fn guard_cred() -> Credential {
  Script(guard_hash)
}

fn wallet_datum(with_guard: Bool) -> WalletDatum {
  let zero_data: Data = 0
  WalletDatum {
    spenders: if with_guard {
      [Pair(guard_hash, zero_data)]
    } else {
      []
    },
    depositors: [],
  }
}

fn wallet_utxo(value: Assets, with_guard: Bool) -> Output {
  Output {
    address: Address { payment_credential: wallet_cred(), stake_credential: None },
    value: value |> add(wallet_hash, wallet_token_name, 1),
    datum: InlineDatum(wallet_datum(with_guard)),
    reference_script: None,
  }
}

fn wallet_input(ref: OutputReference, value: Assets, with_guard: Bool) -> Input {
  Input { output_reference: ref, output: wallet_utxo(value, with_guard) }
}

fn vault_out(value: Assets) -> Output {
  Output {
    address: Address {
      payment_credential: Script(test_vault_policy),
      stake_credential: None,
    },
    value,
    datum: NoDatum,
    reference_script: None,
  }
}

fn fee_out(lovelace: Int) -> Output {
  Output {
    address: Address {
      payment_credential: treasury_cred(),
      stake_credential: None,
    },
    value: from_lovelace(lovelace),
    datum: NoDatum,
    reference_script: None,
  }
}

fn attacker_out(value: Assets) -> Output {
  Output {
    address: Address {
      payment_credential: VerificationKey(attacker_pkh),
      stake_credential: None,
    },
    value,
    datum: NoDatum,
    reference_script: None,
  }
}

fn run_publish(cert: Certificate, tx: Transaction) -> Bool {
  payroll_guard.publish(
    wallet_cred(),
    wallet_token_name,
    test_vault_policy,
    test_settings_policy,
    test_settings_token_name,
    0,
    cert,
    tx,
  )
}

fn run_withdraw(tx: Transaction) -> Bool {
  payroll_guard.withdraw(
    wallet_cred(),
    wallet_token_name,
    test_vault_policy,
    test_settings_policy,
    test_settings_token_name,
    0,
    guard_cred(),
    tx,
  )
}

test success_publish_register_and_unregister() {
  let reg_tx =
    Transaction {
      ..placeholder,
      outputs: [wallet_utxo(from_lovelace(10_000_000), True)],
    }
  let unreg_tx =
    Transaction {
      ..placeholder,
      inputs: [
        wallet_input(mock_output_reference(0), from_lovelace(10_000_000), True),
      ],
      outputs: [wallet_utxo(from_lovelace(10_000_000), False)],
    }
  run_publish(
    RegisterCredential { credential: guard_cred(), deposit: Never },
    reg_tx,
  ) && run_publish(
    UnregisterCredential { credential: guard_cred(), refund: Never },
    unreg_tx,
  )
}

test fail_publish_unregister_while_still_listed() fail {
  let tx =
    Transaction {
      ..placeholder,
      inputs: [
        wallet_input(mock_output_reference(0), from_lovelace(10_000_000), True),
      ],
      outputs: [wallet_utxo(from_lovelace(10_000_000), True)],
    }
  run_publish(
    UnregisterCredential { credential: guard_cred(), refund: Never },
    tx,
  )
}

test success_withdraw_open_stream_and_pay_fee() {
  let tx =
    Transaction {
      ..placeholder,
      inputs: [
        wallet_input(mock_output_reference(0), from_lovelace(300_000_000), True),
      ],
      outputs: [
        wallet_utxo(from_lovelace(198_000_000), True),
        vault_out(from_lovelace(100_000_000)),
        fee_out(1_500_000),
      ],
      fee: 500_000,
    }
      |> with_settings(False, 40, 1_500_000)
  run_withdraw(tx)
}

test success_withdraw_native_token_stream_with_external_fee() {
  let w_in =
    from_lovelace(10_000_000) |> add(test_token_policy, test_token_name, 1000)
  let w_out =
    from_lovelace(8_000_000) |> add(test_token_policy, test_token_name, 400)
  let v_out =
    from_lovelace(2_000_000) |> add(test_token_policy, test_token_name, 600)
  let tx =
    Transaction {
      ..placeholder,
      inputs: [wallet_input(mock_output_reference(0), w_in, True)],
      outputs: [wallet_utxo(w_out, True), vault_out(v_out), fee_out(1_500_000)],
      fee: 500_000,
    }
      |> with_settings(False, 40, 1_500_000)
  run_withdraw(tx)
}

test fail_withdraw_siphon_ada_to_attacker() fail {
  let tx =
    Transaction {
      ..placeholder,
      inputs: [
        wallet_input(mock_output_reference(0), from_lovelace(300_000_000), True),
      ],
      outputs: [
        wallet_utxo(from_lovelace(196_000_000), True),
        vault_out(from_lovelace(100_000_000)),
        fee_out(1_500_000),
        attacker_out(from_lovelace(2_000_000)),
      ],
      fee: 500_000,
    }
      |> with_settings(False, 40, 1_500_000)
  run_withdraw(tx)
}

test fail_withdraw_siphon_native_token_to_attacker() fail {
  let w_in =
    from_lovelace(10_000_000) |> add(test_token_policy, test_token_name, 1000)
  let w_out =
    from_lovelace(8_000_000) |> add(test_token_policy, test_token_name, 300)
  let v_out =
    from_lovelace(2_000_000) |> add(test_token_policy, test_token_name, 600)
  let tx =
    Transaction {
      ..placeholder,
      inputs: [wallet_input(mock_output_reference(0), w_in, True)],
      outputs: [
        wallet_utxo(w_out, True),
        vault_out(v_out),
        attacker_out(
          from_lovelace(2_000_000) |> add(test_token_policy, test_token_name, 100),
        ),
      ],
      fee: 500_000,
    }
      |> with_settings(False, 40, 1_500_000)
  run_withdraw(tx)
}

test fail_withdraw_spoof_with_existing_vault_input() fail {
  let existing_vault_in =
    Input {
      output_reference: mock_output_reference(1),
      output: vault_out(from_lovelace(100_000_000)),
    }
  let tx =
    Transaction {
      ..placeholder,
      inputs: [
        wallet_input(mock_output_reference(0), from_lovelace(300_000_000), True),
        existing_vault_in,
      ],
      outputs: [
        wallet_utxo(from_lovelace(199_500_000), True),
        vault_out(from_lovelace(100_000_000)),
        attacker_out(from_lovelace(100_000_000)),
      ],
      fee: 500_000,
    }
      |> with_settings(False, 40, 1_500_000)
  run_withdraw(tx)
}

test fail_withdraw_missing_settings_ref() fail {
  let tx =
    Transaction {
      ..placeholder,
      inputs: [
        wallet_input(mock_output_reference(0), from_lovelace(300_000_000), True),
      ],
      outputs: [
        wallet_utxo(from_lovelace(198_000_000), True),
        vault_out(from_lovelace(100_000_000)),
        fee_out(1_500_000),
      ],
      fee: 500_000,
    }
  run_withdraw(tx)
}

test fail_withdraw_vacuous_zero_outflow() fail {
  let tx =
    Transaction {
      ..placeholder,
      inputs: [
        wallet_input(mock_output_reference(0), from_lovelace(300_000_000), True),
      ],
      outputs: [
        wallet_utxo(from_lovelace(300_000_000), True),
      ],
      fee: 500_000,
    }
      |> with_settings(False, 40, 1_500_000)
  run_withdraw(tx)
}
