use aiken/collection/list
use aiken/crypto
use aiken/primitive/bytearray
use cardano/address.{Credential}
use cardano/assets.{AssetName, ada_policy_id}
use cardano/transaction.{OutputReference}
use contracts_library/vesting/types.{VestedAsset}

pub const bps_denominator = 10_000

/// Immutable inline datum carried by every `stream_vault` UTxO.
pub type StreamDatum {
  stream_id: AssetName,
  employer: Credential,
  beneficiary: Credential,
  vesting: List<VestedAsset>,
  start_time: Int,
  cliff_time: Int,
  end_time: Int,
  recovery_time: Int,
  cancellable: Bool,
}

/// Inline datum required on each protocol fee output during `OpenStreams`.
/// Binds the fee UTxO to a single `stream_id` to prevent double satisfaction.
pub type FeeReceipt {
  stream_id: AssetName,
}

/// Inline datum required on each accrued payout output during `CancelEarly`.
/// Binds the payout UTxO to a single `stream_id` to prevent double satisfaction.
pub type CancelPayoutReceipt {
  stream_id: AssetName,
}

/// Per-stream creation descriptor passed to `OpenStreams`.
pub type OpenEntry {
  seed_utxo: OutputReference,
  stream_out_ix: Int,
  fee_out_ix: Option<Int>,
}

/// Minting redeemer for `stream_vault`.
pub type StreamMintRedeemer {
  OpenStreams { entries: List<OpenEntry> }
  CloseStreams
}

/// Spending redeemer for `stream_vault`.
pub type StreamSpendRedeemer {
  Claim { cont_out_ix: Option<Int> }
  CancelEarly { payout_out_ix: Option<Int> }
  Recover
}

/// Deterministic 32-byte stream identity derived from a consumed seed UTxO.
/// Encodes `transaction_id` (32 bytes) || `output_index` (4-byte big-endian)
/// so off-chain TypeScript can compute the identical hash without CBOR drift.
pub fn compute_stream_id(seed_utxo: OutputReference) -> AssetName {
  expect seed_utxo.output_index >= 0
  let preimage =
    bytearray.concat(
      seed_utxo.transaction_id,
      bytearray.from_int_big_endian(seed_utxo.output_index, 4),
    )
  crypto.blake2b_256(preimage)
}

/// Compute the protocol opening fee in lovelace for a stream bundle.
/// Returns 0 when `fee_bps == 0`; otherwise returns
/// `max(min_fee_lovelace, ada_total * fee_bps / 10_000)`.
pub fn compute_protocol_fee(
  vesting: List<VestedAsset>,
  fee_bps: Int,
  min_fee_lovelace: Int,
) -> Int {
  if fee_bps == 0 {
    0
  } else {
    let ada_total =
      when
        list.find(
          vesting,
          fn(asset) { asset.policy == ada_policy_id && asset.name == "" },
        )
      is {
        Some(ada_asset) -> ada_asset.total
        None -> 0
      }
    let pct_fee = ada_total * fee_bps / bps_denominator
    if pct_fee > min_fee_lovelace {
      pct_fee
    } else {
      min_fee_lovelace
    }
  }
}

/// True when `start_time < end_time`, `start_time <= cliff_time <= end_time`,
/// and `end_time < recovery_time`.
pub fn schedule_well_formed(
  start_time: Int,
  cliff_time: Int,
  end_time: Int,
  recovery_time: Int,
) -> Bool {
  start_time < end_time && start_time <= cliff_time && cliff_time <= end_time && end_time < recovery_time
}

test compute_stream_id_matches_offchain_vector() {
  let ref =
    OutputReference {
      transaction_id: #"0000000000000000000000000000000000000000000000000000000000000001",
      output_index: 0,
    }
  compute_stream_id(ref) == #"52a97949c55273ae17940713bf0137ee60b1ee28fc4c6186ded5883ad9f376a1"
}
