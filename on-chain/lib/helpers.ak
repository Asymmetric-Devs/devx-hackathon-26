use cardano/address.{Address, Credential, Script, VerificationKey}
use cardano/assets.{AssetName, PolicyId, add, from_lovelace}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use contracts_library/settings/types.{SettingsDatum}
use protocol_settings.{ProtocolSettings, StreamProtocolParams}

pub const test_settings_policy: PolicyId =
  #"11111111111111111111111111111111111111111111111111111111"

pub const test_settings_token_name: AssetName = "settings"

pub const test_vault_policy: PolicyId =
  #"22222222222222222222222222222222222222222222222222222222"

pub const test_token_policy: PolicyId =
  #"33333333333333333333333333333333333333333333333333333333"

pub const test_token_name: AssetName = "USDC"

pub const employer_pkh =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

pub const beneficiary_pkh =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

pub const treasury_pkh =
  #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

pub const attacker_pkh =
  #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddd"

pub const stake_pkh =
  #"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"

pub fn employer_cred() -> Credential {
  VerificationKey(employer_pkh)
}

pub fn beneficiary_cred() -> Credential {
  VerificationKey(beneficiary_pkh)
}

pub fn treasury_cred() -> Credential {
  VerificationKey(treasury_pkh)
}

pub fn attacker_cred() -> Credential {
  VerificationKey(attacker_pkh)
}

pub fn mock_output_reference(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000001",
    output_index: index,
  }
}

pub fn mock_input(output_reference: OutputReference) -> Input {
  Input {
    output_reference,
    output: Output {
      address: address.from_verification_key(employer_pkh),
      value: from_lovelace(10_000_000),
      datum: NoDatum,
      reference_script: None,
    },
  }
}

pub fn mock_settings_input(
  pause_protocol: Bool,
  fee_bps: Int,
  min_fee_lovelace: Int,
) -> Input {
  let current: Data =
    ProtocolSettings {
      params: StreamProtocolParams {
        pause_protocol,
        fee_bps,
        min_fee_lovelace,
        treasury_credential: treasury_cred(),
      },
    }
  Input {
    output_reference: mock_output_reference(99),
    output: Output {
      address: address.from_script(test_settings_policy),
      value: from_lovelace(2_000_000)
        |> add(test_settings_policy, test_settings_token_name, 1),
      datum: InlineDatum(SettingsDatum { current, next: None, next_apply: None }),
      reference_script: None,
    },
  }
}

pub fn with_settings(
  tx: Transaction,
  pause_protocol: Bool,
  fee_bps: Int,
  min_fee_lovelace: Int,
) -> Transaction {
  Transaction {
    ..tx,
    reference_inputs: [
      mock_settings_input(pause_protocol, fee_bps, min_fee_lovelace),
    ],
  }
}

pub fn vault_address() -> Address {
  address.from_script(test_vault_policy)
}

pub fn vault_staked_address() -> Address {
  Address {
    payment_credential: Script(test_vault_policy),
    stake_credential: Some(address.Inline(VerificationKey(stake_pkh))),
  }
}
