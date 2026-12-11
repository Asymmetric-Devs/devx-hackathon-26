import { useCallback, useMemo, useState } from "react";
import { CheckCircle2, Info, X } from "lucide-react";
import {
  addressToCredential,
  computeCancelOwedBundle,
  computeProtocolFee,
  computeStreamId,
  computeStreamSnapshot,
  formatLovelaceAsAda,
  type StreamProtocolParams,
} from "devx-hackathon-26-off-chain";

import {
  type ConnectedWalletState,
  executeLiveCancelEarly,
  executeLiveClaimStream,
  executeLiveOpenStreams,
  fetchLiveProtocolData,
  formatShortHash,
  hasLiveProviderConfig,
  loadProviderConfig,
  saveProviderConfig,
} from "./lib/cardano";
import {
  createInitialReceipts,
  createInitialSandboxStreams,
  INITIAL_PROTOCOL_PARAMS,
  INITIAL_SANDBOX_TREASURY,
  SANDBOX_EMPLOYER_HASH,
  SANDBOX_GUARD_HASH,
  SANDBOX_VAULT_HASH,
} from "./lib/sandbox";
import type {
  ActiveTab,
  AppMode,
  LabeledStream,
  ProviderSettingsConfig,
  ReceiptRecord,
  SandboxTreasurySnapshot,
} from "./types";
import { AnalyticsRunwayView } from "./components/AnalyticsRunwayView";
import type { NewStreamInput } from "./components/CreateStreamModal";
import { MyStreamsView } from "./components/MyStreamsView";
import { PayrollTreasuryView } from "./components/PayrollTreasuryView";
import { ProviderConfigModal } from "./components/ProviderConfigModal";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { WalletModal } from "./components/WalletModal";

const DAY_MS = 86_400_000;

type ToastMessage = {
  tone: "success" | "warning" | "info";
  title: string;
  detail: string;
};

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("streams");
  const [providerConfig, setProviderConfig] = useState<ProviderSettingsConfig>(
    () => loadProviderConfig(),
  );
  const [mode, setMode] = useState<AppMode>(() =>
    hasLiveProviderConfig(loadProviderConfig()) ? "live" : "sandbox",
  );
  const [wallet, setWallet] = useState<ConnectedWalletState | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [providerModalOpen, setProviderModalOpen] = useState(false);

  // Protocol & ledger state
  const [protocolParams, setProtocolParams] = useState<StreamProtocolParams>(
    INITIAL_PROTOCOL_PARAMS,
  );
  const [streams, setStreams] = useState<LabeledStream[]>(() =>
    createInitialSandboxStreams(Date.now()),
  );
  const [treasury, setTreasury] = useState<SandboxTreasurySnapshot>(
    INITIAL_SANDBOX_TREASURY,
  );
  const [receipts, setReceipts] = useState<ReceiptRecord[]>(() =>
    createInitialReceipts(Date.now()),
  );
  const [busyStreamId, setBusyStreamId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const canUseLive = useMemo(
    () => hasLiveProviderConfig(providerConfig),
    [providerConfig],
  );

  const syncLiveChain = useCallback(
    async (cfg: ProviderSettingsConfig) => {
      setIsSyncing(true);
      try {
        const live = await fetchLiveProtocolData(cfg);
        setProtocolParams(live.params);
        setStreams(
          live.streams.map((s, idx) => ({
            ...s,
            label: `On-chain Stream #${idx + 1}`,
            department: "Preprod Ledger",
            beneficiaryDisplay: formatShortHash(s.datum.beneficiary.hash, 8, 6),
            employerDisplay: formatShortHash(s.datum.employer.hash, 8, 6),
            role: "both",
          })),
        );
        setToast({
          tone: "success",
          title: `Synced with Cardano ${cfg.network}`,
          detail: `Loaded ${live.streams.length} active stream vault(s) and on-chain Settings.`,
        });
      } catch (err) {
        setToast({
          tone: "warning",
          title: "Could not sync live provider",
          detail:
            err instanceof Error
              ? err.message
              : "Check your Preprod provider key and Settings addresses.",
        });
      } finally {
        setIsSyncing(false);
      }
    },
    [],
  );

  const handleToggleMode = (next: AppMode) => {
    if (next === "sandbox") {
      setMode("sandbox");
      setProtocolParams(INITIAL_PROTOCOL_PARAMS);
      setStreams(createInitialSandboxStreams(Date.now()));
      setTreasury(INITIAL_SANDBOX_TREASURY);
      setToast({
        tone: "info",
        title: "Switched to Local Sandbox",
        detail:
          "All live per-second counters, fee formulas, and runway projections run on the real off-chain engine.",
      });
      return;
    }
    setMode("live");
    void syncLiveChain(providerConfig);
  };

  const handleSaveProviderConfig = (
    next: ProviderSettingsConfig,
    switchToLive: boolean,
  ) => {
    setProviderConfig(next);
    saveProviderConfig(next);
    if (switchToLive && hasLiveProviderConfig(next)) {
      setMode("live");
      void syncLiveChain(next);
    } else {
      setToast({
        tone: "info",
        title: "Provider settings saved",
        detail: "Stored locally in browser storage.",
      });
    }
  };

  const handleClaimStream = async (stream: LabeledStream) => {
    setBusyStreamId(stream.datum.streamId);
    try {
      if (mode === "live") {
        if (!wallet) {
          setWalletModalOpen(true);
          return;
        }
        const txHash = await executeLiveClaimStream(
          providerConfig,
          wallet,
          stream.utxo,
        );
        setToast({
          tone: "success",
          title: "Claim transaction submitted",
          detail: `Tx ${formatShortHash(txHash, 12, 8)} sent to Cardano ${providerConfig.network}.`,
        });
        await syncLiveChain(providerConfig);
        return;
      }

      // Local Sandbox execution using exact off-chain snapshot math
      const now = Date.now();
      const snap = computeStreamSnapshot(
        stream.datum,
        stream.utxo.output.amount,
        now,
      );
      if (snap.isBeforeCliff) {
        setToast({
          tone: "warning",
          title: "Cliff not reached yet",
          detail: "Validator rejects claims strictly before cliff_time.",
        });
        return;
      }

      const simTxHash = randomHex(32);
      if (snap.isComplete) {
        setStreams((prev) =>
          prev.filter((s) => s.datum.streamId !== stream.datum.streamId),
        );
        setReceipts((prev) => [
          {
            id: `rcpt-${Date.now()}`,
            kind: "claim",
            timestampMs: now,
            amountAda: formatLovelaceAsAda(snap.currentLovelace),
            counterparty: stream.label,
            txHash: simTxHash,
            note: "Final claim completed; stream NFT burned (-1)",
          },
          ...prev,
        ]);
        setToast({
          tone: "success",
          title: `Final claim settled (${formatLovelaceAsAda(snap.currentLovelace)} ADA)`,
          detail: "Stream NFT burned and vault closed.",
        });
      } else {
        const minLovelace = 1_500_000n;
        const newRemaining =
          snap.unvestedLovelace > minLovelace
            ? snap.unvestedLovelace
            : minLovelace;
        const withdrawnNow =
          snap.currentLovelace > newRemaining
            ? snap.currentLovelace - newRemaining
            : 0n;
        setStreams((prev) =>
          prev.map((s) =>
            s.datum.streamId !== stream.datum.streamId
              ? s
              : {
                  ...s,
                  utxo: {
                    ...s.utxo,
                    input: { txHash: simTxHash, outputIndex: 0 },
                    output: {
                      ...s.utxo.output,
                      amount: s.utxo.output.amount.map((a) =>
                        a.unit === "lovelace"
                          ? { unit: "lovelace", quantity: newRemaining.toString() }
                          : a,
                      ),
                    },
                  },
                },
          ),
        );
        setReceipts((prev) => [
          {
            id: `rcpt-${Date.now()}`,
            kind: "claim",
            timestampMs: now,
            amountAda: formatLovelaceAsAda(withdrawnNow),
            counterparty: stream.label,
            txHash: simTxHash,
            note: "Partial claim (continuing vault UTxO preserved)",
          },
          ...prev,
        ]);
        setToast({
          tone: "success",
          title: `Withdrew ${formatLovelaceAsAda(withdrawnNow)} ADA`,
          detail: `Continuing vault retains ${formatLovelaceAsAda(newRemaining)} ADA unvested + stream NFT.`,
        });
      }
    } finally {
      setBusyStreamId(null);
    }
  };

  const handleCreateStreams = async (inputs: NewStreamInput[]) => {
    const now = Date.now();
    if (mode === "live") {
      if (!wallet) {
        setWalletModalOpen(true);
        throw new Error("Connect a CIP-30 wallet first to submit on Preprod.");
      }
      const specs = inputs.map((i) => ({
        beneficiary: addressToCredential(i.beneficiaryAddress),
        vesting: [{ policyId: "", assetName: "", total: i.amountLovelace }],
        startTime: now,
        cliffTime: now + i.cliffDays * DAY_MS,
        endTime: now + i.durationDays * DAY_MS,
        recoveryTime: now + (i.durationDays + 30) * DAY_MS,
        cancellable: i.cancellable,
      }));
      const txHash = await executeLiveOpenStreams(providerConfig, wallet, specs);
      setToast({
        tone: "success",
        title: `Opened ${inputs.length} stream(s) on ${providerConfig.network}`,
        detail: `Tx ${formatShortHash(txHash, 12, 8)} submitted with unique FeeReceipt output(s).`,
      });
      await syncLiveChain(providerConfig);
      return;
    }

    // Local Sandbox creation using exact off-chain stream_id & fee calculation
    const txHash = randomHex(32);
    let totalTreasuryOut = 0n;
    let totalFees = 0n;
    const created: LabeledStream[] = inputs.map((item, idx) => {
      const seed = { txHash, outputIndex: idx };
      const streamId = computeStreamId(seed);
      const fee = computeProtocolFee(
        [{ policyId: "", assetName: "", total: item.amountLovelace }],
        protocolParams.feeBps,
        protocolParams.minFeeLovelace,
      );
      totalFees += fee;
      if (item.fundFromTreasury) {
        totalTreasuryOut += item.amountLovelace + fee;
      }

      return {
        label: item.label,
        department: item.department,
        beneficiaryDisplay: formatShortHash(item.beneficiaryAddress, 11, 6),
        employerDisplay: item.fundFromTreasury
          ? "Acme Cardano Treasury (2/3)"
          : "Employer Wallet",
        role: "both",
        utxo: {
          input: { txHash, outputIndex: idx },
          output: {
            address: `addr_test1w${SANDBOX_VAULT_HASH.slice(0, 48)}`,
            amount: [
              { unit: "lovelace", quantity: item.amountLovelace.toString() },
              { unit: SANDBOX_VAULT_HASH + streamId, quantity: "1" },
            ],
          },
        },
        datum: {
          streamId,
          employer: { kind: "key", hash: SANDBOX_EMPLOYER_HASH },
          beneficiary: { kind: "key", hash: randomHex(28) },
          vesting: [{ policyId: "", assetName: "", total: item.amountLovelace }],
          startTime: now,
          cliffTime: now + item.cliffDays * DAY_MS,
          endTime: now + item.durationDays * DAY_MS,
          recoveryTime: now + (item.durationDays + 30) * DAY_MS,
          cancellable: item.cancellable,
        },
      };
    });

    setStreams((prev) => [...created, ...prev]);
    if (totalTreasuryOut > 0n) {
      setTreasury((prev) => ({
        ...prev,
        lovelaceBalance:
          prev.lovelaceBalance > totalTreasuryOut
            ? prev.lovelaceBalance - totalTreasuryOut
            : 0n,
        periodSpentLovelace: prev.periodSpentLovelace + totalTreasuryOut,
      }));
    }
    setReceipts((prev) => [
      {
        id: `rcpt-${Date.now()}`,
        kind: "open_fee",
        timestampMs: now,
        amountAda: formatLovelaceAsAda(totalFees),
        counterparty: "Protocol Fee Treasury",
        txHash,
        note: `${inputs.length} distinct FeeReceipt datum(s) minted in 1 tx`,
      },
      ...prev,
    ]);
    setToast({
      tone: "success",
      title: `Opened ${inputs.length} continuous stream${inputs.length > 1 ? "s" : ""}`,
      detail: `Protocol fee settled: ${formatLovelaceAsAda(totalFees)} ADA.`,
    });
  };

  const handleCancelEarly = async (stream: LabeledStream) => {
    if (mode === "live") {
      if (!wallet) {
        setWalletModalOpen(true);
        return;
      }
      const txHash = await executeLiveCancelEarly(
        providerConfig,
        wallet,
        stream.utxo,
      );
      setToast({
        tone: "success",
        title: "Early cancel submitted",
        detail: `Tx ${formatShortHash(txHash, 12, 8)} settled accrued split and burned stream NFT.`,
      });
      await syncLiveChain(providerConfig);
      return;
    }

    const cancelAt = Math.min(Date.now() + 120_000, stream.datum.endTime - 2000);
    const currentLovelace = BigInt(
      stream.utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0",
    );
    const owed =
      computeCancelOwedBundle(
        stream.datum,
        stream.utxo.output.amount,
        cancelAt,
      ).find((a) => a.policyId === "")?.total ?? 0n;
    const refund = currentLovelace > owed ? currentLovelace - owed : 0n;
    const txHash = randomHex(32);

    setStreams((prev) =>
      prev.filter((s) => s.datum.streamId !== stream.datum.streamId),
    );
    setTreasury((prev) => ({
      ...prev,
      lovelaceBalance: prev.lovelaceBalance + refund,
    }));
    setReceipts((prev) => [
      {
        id: `rcpt-${Date.now()}`,
        kind: "cancel_payout",
        timestampMs: Date.now(),
        amountAda: formatLovelaceAsAda(owed),
        counterparty: stream.label,
        txHash,
        note: `CancelPayoutReceipt paid; ${formatLovelaceAsAda(refund)} ADA refunded to treasury`,
      },
      ...prev,
    ]);
    setToast({
      tone: "info",
      title: "Stream cancelled with accrued protection",
      detail: `${formatLovelaceAsAda(owed)} ADA sent to beneficiary; ${formatLovelaceAsAda(refund)} ADA returned to treasury.`,
    });
  };

  const handleDepositTreasury = (amountLovelace: bigint) => {
    setTreasury((prev) => ({
      ...prev,
      lovelaceBalance: prev.lovelaceBalance + amountLovelace,
    }));
    setReceipts((prev) => [
      {
        id: `rcpt-${Date.now()}`,
        kind: "treasury_deposit",
        timestampMs: Date.now(),
        amountAda: formatLovelaceAsAda(amountLovelace),
        counterparty: "Acme Cardano Treasury",
        txHash: randomHex(32),
        note: "SmartWallet Deposit continuation validated",
      },
      ...prev,
    ]);
    setToast({
      tone: "success",
      title: `Deposited ${formatLovelaceAsAda(amountLovelace)} ADA`,
      detail: "Treasury balance and runway forecast updated.",
    });
  };

  const handleSimulateSiphon = () => {
    setReceipts((prev) => [
      {
        id: `rcpt-${Date.now()}`,
        kind: "guard_blocked",
        timestampMs: Date.now(),
        amountAda: "20.000000",
        counterparty: "External address (blocked)",
        txHash: "rejected-on-chain-phase2-validator",
        note: "payroll_guard.withdraw failed: net_wallet_ada_out > net_vault_ada_in + net_treasury_ada_in + fee",
      },
      ...prev,
    ]);
    setToast({
      tone: "warning",
      title: "Blocked by payroll_guard withdraw-0 validator",
      detail:
        "Even with a valid operator key, SmartWallet funds cannot be routed outside stream_vault and protocol fee outputs.",
    });
  };

  const incomingStreams = useMemo(
    () => streams.filter((s) => s.role === "incoming" || s.role === "both"),
    [streams],
  );

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        mode={mode}
        network={providerConfig.network}
        streamVaultHash={SANDBOX_VAULT_HASH}
        payrollGuardHash={SANDBOX_GUARD_HASH}
        incomingCount={incomingStreams.length}
        outgoingCount={streams.length}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          mode={mode}
          canUseLive={canUseLive}
          onToggleMode={handleToggleMode}
          protocolParams={protocolParams}
          onToggleSandboxPause={
            mode === "sandbox"
              ? () =>
                  setProtocolParams((p) => ({
                    ...p,
                    pauseProtocol: !p.pauseProtocol,
                  }))
              : undefined
          }
          wallet={wallet}
          onOpenWalletModal={() => setWalletModalOpen(true)}
          onOpenProviderModal={() => setProviderModalOpen(true)}
          onRefreshLive={
            mode === "live" ? () => void syncLiveChain(providerConfig) : undefined
          }
          isSyncing={isSyncing}
        />

        <main className="mx-auto w-full max-w-[1180px] flex-1 px-5 py-6">
          {toast ? (
            <div
              role="status"
              className={`mb-5 flex items-start justify-between gap-3 rounded-md border px-4 py-3 text-[13px] ${
                toast.tone === "success"
                  ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald)]"
                  : toast.tone === "warning"
                    ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {toast.tone === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div>
                  <div className="font-semibold">{toast.title}</div>
                  <div className="mt-0.5 opacity-90">{toast.detail}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="rounded p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {activeTab === "streams" ? (
            <MyStreamsView
              streams={incomingStreams}
              receipts={receipts}
              protocolPaused={protocolParams.pauseProtocol}
              onClaimStream={handleClaimStream}
              busyStreamId={busyStreamId}
            />
          ) : activeTab === "payroll" ? (
            <PayrollTreasuryView
              streams={streams}
              treasury={treasury}
              protocolParams={protocolParams}
              onCreateStreams={handleCreateStreams}
              onCancelEarly={handleCancelEarly}
              onDepositTreasury={handleDepositTreasury}
              onSimulateSiphon={handleSimulateSiphon}
            />
          ) : (
            <AnalyticsRunwayView streams={streams} treasury={treasury} />
          )}
        </main>
      </div>

      <WalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        connected={wallet}
        onConnected={(w) => {
          setWallet(w);
          setToast({
            tone: "success",
            title: `Connected ${w.name}`,
            detail: `Address ${formatShortHash(w.address, 10, 6)} ready to sign transactions.`,
          });
        }}
        onDisconnect={() => {
          setWallet(null);
          setToast({
            tone: "info",
            title: "Wallet disconnected",
            detail: "You can reconnect any CIP-30 wallet at any time.",
          });
        }}
        expectedNetworkId={providerConfig.network === "mainnet" ? 1 : 0}
      />

      <ProviderConfigModal
        open={providerModalOpen}
        onClose={() => setProviderModalOpen(false)}
        config={providerConfig}
        onSave={handleSaveProviderConfig}
      />
    </div>
  );
}

export default App;
