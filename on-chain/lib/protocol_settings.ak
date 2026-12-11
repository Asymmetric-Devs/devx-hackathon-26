use cardano/address.{Credential}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{Transaction}
use contracts_library/settings/utils.{get_settings_datum}

/// Maximum configurable protocol fee (10.00% = 1000 bps).
pub const max_fee_bps = 1000

/// Global protocol configuration stored inside `SettingsDatum.current`.
pub type StreamProtocolParams {
  pause_protocol: Bool,
  fee_bps: Int,
  min_fee_lovelace: Int,
  treasury_credential: Credential,
}

/// Single-field wrapper required by contracts-library's `settings_typed`
/// (`Constr(0, [_])`).
pub type ProtocolSettings {
  params: StreamProtocolParams,
}

/// Read the protocol parameters from the Settings UTxO reference input.
/// `settings_policy` and `settings_token_name` must come from validator
/// parameters, never from a datum or redeemer.
pub fn read(
  tx: Transaction,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> StreamProtocolParams {
  let datum = get_settings_datum(tx, settings_policy, settings_token_name)
  expect settings: ProtocolSettings = datum.current
  settings.params
}
