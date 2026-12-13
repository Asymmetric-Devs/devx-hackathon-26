import { useCallback, useEffect, useMemo, useState } from "react";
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

import { useI18n } from "./i18n";
import {
  type ConnectedWalletState,
  executeLiveCancelEarly,
  executeLiveClaimStream,
  executeLiveOpenStreams,
  fetchLiveProtocolData,
  formatShortHash,
  formatWalletError,
  hasEnvManagedProvider,
  hasLiveProviderConfig,
  loadProviderConfig,
  PREPROD_STREAM_VAULT_POLICY_ID,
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
import { LandingPage } from "./components/LandingPage";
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

type AppRoute = {
  view: "landing" | "desk";
  tab: ActiveTab;
};

function parseRouteFromHash(): AppRoute {
  const raw = window.location.hash.replace(/^#/, "");
  if (raw.startsWith("/desk/treasury") || raw.startsWith("/desk/payroll")) {
    return { view: "desk", tab: "payroll" };
  }
  if (raw.startsWith("/desk/analytics")) {
    return { view: "desk", tab: "analytics" };
  }
  if (raw.startsWith("/desk")) {
    return { view: "desk", tab: "streams" };
  }
  return { view: "landing", tab: "streams" };
}

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function App() {
  const { t } = useI18n();
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromHash());
  const [providerConfig, setProviderConfig] = useState<ProviderSettingsConfig>(
    () => loadProviderConfig(),
  );
  const [mode, setMode] = useState<AppMode>(() =>
    hasLiveProviderConfig(loadProviderConfig()) ? "live" : "sandbox",
  );
  const [wallet, setWallet] = useState<ConnectedWalletState | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [providerModalOpen, setProviderModalOpen] = useState(false);

  const [protocolParams, setProtocolParams] = useState<StreamProtocolParams>(
    INITIAL_PROTOCOL_PARAMS,
  );
  const [streams, setStreams] = useState<LabeledStream[]>(() =>
    hasLiveProviderConfig(loadProviderConfig())
      ? []
      : createInitialSandboxStreams(Date.now()),
  );
  const [treasury, setTreasury] = useState<SandboxTreasurySnapshot>(
    INITIAL_SANDBOX_TREASURY,
  );
  const [receipts, setReceipts] = useState<ReceiptRecord[]>(() =>
    hasLiveProviderConfig(loadProviderConfig())
      ? []
      : createInitialReceipts(Date.now()),
  );
  const [busyStreamId, setBusyStreamId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    const onHashChange = () => setRoute(parseRouteFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigateToLanding = useCallback(() => {
    window.location.hash = "#/";
    setRoute({ view: "landing", tab: "streams" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const navigateToDesk = useCallback((tab: ActiveTab = "streams") => {
    const slug =
      tab === "payroll"
        ? "treasury"
        : tab === "analytics"
          ? "analytics"
          : "streams";
    window.location.hash = `#/desk/${slug}`;
    setRoute({ view: "desk", tab });
    window.scrollTo({ top: 0 });
  }, []);

  const canUseLive = useMemo(
    () => hasLiveProviderConfig(providerConfig),
    [providerConfig],
  );
  const showProviderConfig = useMemo(() => !hasEnvManagedProvider(), []);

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
            department: `Cardano ${cfg.network}`,
            beneficiaryDisplay: formatShortHash(s.datum.beneficiary.hash, 8, 6),
            employerDisplay: formatShortHash(s.datum.employer.hash, 8, 6),
            role: "both",
          })),
        );
        if (live.receipts.length > 0) {
          setReceipts(live.receipts);
        }
        setToast({
          tone: "success",
          title: `${t.toasts.syncedTitle} ${cfg.network}`,
          detail: `${live.streams.length} · ${t.toasts.syncedDetail}`,
        });
      } catch (err) {
        setToast({
          tone: "warning",
          title: t.toasts.syncFailTitle,
          detail:
            err instanceof Error ? err.message : t.toasts.syncFailDetail,
        });
      } finally {
        setIsSyncing(false);
      }
    },
    [t],
  );

  const schedulePostTxSync = useCallback(
    (cfg: ProviderSettingsConfig, activeWallet: ConnectedWalletState | null) => {
      const delays = [15_000, 30_000, 50_000];
      for (const ms of delays) {
        window.setTimeout(async () => {
          await syncLiveChain(cfg);
          if (activeWallet) {
            try {
              const bal = await activeWallet.wallet.getBalance();
              const lovelace = BigInt(
                bal.find((a) => a.unit === "lovelace")?.quantity ?? "0",
              );
              setWallet((prev) =>
                prev && prev.address === activeWallet.address
                  ? { ...prev, balanceLovelace: lovelace }
                  : prev,
              );
            } catch {
              // Ignore transient wallet refresh errors
            }
          }
        }, ms);
      }
    },
    [syncLiveChain],
  );

  // When booting directly into Live Preprod (e.g. via frontend/.env.local), sync chain on mount.
  useEffect(() => {
    if (mode === "live" && hasLiveProviderConfig(providerConfig)) {
      void syncLiveChain(providerConfig);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleMode = (next: AppMode) => {
    if (next === "sandbox") {
      setMode("sandbox");
      setProtocolParams(INITIAL_PROTOCOL_PARAMS);
      setStreams(createInitialSandboxStreams(Date.now()));
      setTreasury(INITIAL_SANDBOX_TREASURY);
      setReceipts(createInitialReceipts(Date.now()));
      setToast({
        tone: "info",
        title: t.toasts.sandboxTitle,
        detail: t.toasts.sandboxDetail,
      });
      return;
    }
    setMode("live");
    setStreams([]);
    setReceipts([]);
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
        title: t.toasts.providerSavedTitle,
        detail: t.toasts.providerSavedDetail,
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
        setReceipts((prev) => [
          {
            id: `live-claim-${Date.now()}`,
            kind: "claim",
            timestampMs: Date.now(),
            amountAda: formatLovelaceAsAda(
              computeStreamSnapshot(
                stream.datum,
                stream.utxo.output.amount,
                Date.now(),
              ).claimableLovelace,
            ),
            counterparty: stream.label,
            txHash,
            note: "Submitted to Cardano Preprod (~20s confirmation)",
            noteEs: "Enviada a Cardano Preprod (~20s para confirmar)",
          },
          ...prev,
        ]);
        setToast({
          tone: "success",
          title: t.toasts.claimLiveTitle,
          detail: `Tx ${formatShortHash(txHash, 12, 8)} · Cardano ${providerConfig.network} (~20s)`,
        });
        schedulePostTxSync(providerConfig, wallet);
        return;
      }

      const now = Date.now();
      const snap = computeStreamSnapshot(
        stream.datum,
        stream.utxo.output.amount,
        now,
      );
      if (snap.isBeforeCliff) {
        setToast({
          tone: "warning",
          title: t.toasts.cliffTitle,
          detail: t.toasts.cliffDetail,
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
          title: `${t.toasts.finalClaimTitle} (${formatLovelaceAsAda(snap.currentLovelace)} ADA)`,
          detail: t.toasts.finalClaimDetail,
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
          title: `${t.toasts.partialClaimPrefix} ${formatLovelaceAsAda(withdrawnNow)} ADA`,
          detail: `${t.toasts.partialClaimDetail1} ${formatLovelaceAsAda(newRemaining)} ${t.toasts.partialClaimDetail2}`,
        });
      }
    } catch (err) {
      setToast({
        tone: "warning",
        title:
          t.common.cancel === "Cancelar"
            ? "Retiro rechazado"
            : "Claim rejected",
        detail: formatWalletError(
          err,
          t.common.cancel === "Cancelar"
            ? "Solo la billetera beneficiaria (con ~5 tADA para colateral) puede firmar el retiro."
            : "Only the beneficiary wallet (with ~5 tADA collateral) can sign Claim.",
        ),
      });
    } finally {
      setBusyStreamId(null);
    }
  };

  const handleCreateStreams = async (
    inputs: NewStreamInput[],
    onProgress?: (stage: string) => void,
  ) => {
    const now = Date.now();
    if (mode === "live") {
      if (!wallet) {
        setWalletModalOpen(true);
        throw new Error("Connect a CIP-30 wallet first to submit on Preprod.");
      }
      const drafts = inputs.map((i) => ({
        beneficiaryAddress: i.beneficiaryAddress,
        amountLovelace: i.amountLovelace,
        durationMs: i.durationMs,
        cliffMs: i.cliffMs,
        cancellable: i.cancellable,
      }));
      const txHash = await executeLiveOpenStreams(
        providerConfig,
        wallet,
        drafts,
        onProgress,
      );
      setReceipts((prev) => [
        {
          id: `live-open-${Date.now()}`,
          kind: "open_fee",
          timestampMs: Date.now(),
          amountAda: formatLovelaceAsAda(
            inputs.reduce((s, i) => s + i.amountLovelace, 0n),
          ),
          counterparty: `${inputs.length} Preprod stream(s)`,
          txHash,
          note: "Submitted to Cardano Preprod (~20s confirmation)",
          noteEs: "Enviada a Cardano Preprod (~20s para confirmar)",
        },
        ...prev,
      ]);
      setToast({
        tone: "success",
        title: `${t.toasts.openedStreamsPrefix} ${inputs.length} ${inputs.length > 1 ? t.toasts.openedStreamsPlural : t.toasts.openedStreamsSingle}`,
        detail: `Tx ${formatShortHash(txHash, 12, 8)} · FeeReceipt (~20s)`,
      });
      schedulePostTxSync(providerConfig, wallet);
      return;
    }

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
          cliffTime: now + item.cliffMs,
          endTime: now + item.durationMs,
          recoveryTime: now + item.durationMs + 30 * DAY_MS,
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
      title: `${t.toasts.openedStreamsPrefix} ${inputs.length} ${inputs.length > 1 ? t.toasts.openedStreamsPlural : t.toasts.openedStreamsSingle}`,
      detail: `${t.toasts.feeSettledPrefix} ${formatLovelaceAsAda(totalFees)} ADA.`,
    });
  };

  const handleCancelEarly = async (stream: LabeledStream) => {
    if (mode === "live") {
      if (!wallet) {
        setWalletModalOpen(true);
        return;
      }
      try {
        const txHash = await executeLiveCancelEarly(
          providerConfig,
          wallet,
          stream.utxo,
        );
        setReceipts((prev) => [
          {
            id: `live-cancel-${Date.now()}`,
            kind: "cancel_payout",
            timestampMs: Date.now(),
            amountAda: formatLovelaceAsAda(
              computeStreamSnapshot(
                stream.datum,
                stream.utxo.output.amount,
                Date.now(),
              ).claimableLovelace,
            ),
            counterparty: stream.label,
            txHash,
            note: "CancelEarly submitted to Cardano Preprod (~20s)",
            noteEs: "Cancelación enviada a Cardano Preprod (~20s)",
          },
          ...prev,
        ]);
        setToast({
          tone: "success",
          title: t.toasts.cancelLiveTitle,
          detail: `Tx ${formatShortHash(txHash, 12, 8)} · CancelPayoutReceipt (~20s)`,
        });
        schedulePostTxSync(providerConfig, wallet);
      } catch (err) {
        setToast({
          tone: "warning",
          title:
            t.common.cancel === "Cancelar"
              ? "Cancelación rechazada"
              : "Early cancel rejected",
          detail: formatWalletError(
            err,
            t.common.cancel === "Cancelar"
              ? "Solo la billetera del empleador puede cancelar antes del vencimiento."
              : "Only the employer wallet can cancel early before end_time.",
          ),
        });
      }
      return;
    }

    const cancelAt = Math.min(Date.now() + 120_000, stream.datum.endTime - 2000);
    const currentLovelace = BigInt(
      stream.utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ??
        "0",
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
      title: t.toasts.cancelSandboxTitle,
      detail: `${formatLovelaceAsAda(owed)} ${t.toasts.cancelSandboxMid} ${formatLovelaceAsAda(refund)} ${t.toasts.cancelSandboxEnd}`,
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
      title: `${t.toasts.depositPrefix} ${formatLovelaceAsAda(amountLovelace)} ADA`,
      detail: t.toasts.depositDetail,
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
      title: t.toasts.siphonTitle,
      detail: t.toasts.siphonDetail,
    });
  };

  const connectedKeyHash = useMemo(() => {
    if (!wallet) return null;
    try {
      return addressToCredential(wallet.address).hash.toLowerCase();
    } catch {
      return null;
    }
  }, [wallet]);

  const incomingStreams = useMemo(() => {
    if (mode === "sandbox") {
      return streams.filter((s) => s.role === "incoming" || s.role === "both");
    }
    if (!connectedKeyHash) return [];
    return streams.filter(
      (s) => s.datum.beneficiary.hash.toLowerCase() === connectedKeyHash,
    );
  }, [mode, streams, connectedKeyHash]);

  const outgoingStreams = useMemo(() => {
    if (mode === "sandbox") return streams;
    if (!connectedKeyHash) return [];
    return streams.filter(
      (s) => s.datum.employer.hash.toLowerCase() === connectedKeyHash,
    );
  }, [mode, streams, connectedKeyHash]);

  const resolvedVaultHash =
    mode === "live" ? PREPROD_STREAM_VAULT_POLICY_ID : SANDBOX_VAULT_HASH;

  return (
    <>
      {route.view === "landing" ? (
        <LandingPage
          mode={mode}
          network={providerConfig.network}
          streams={streams}
          protocolParams={protocolParams}
          isSyncing={isSyncing}
          onLaunchDesk={navigateToDesk}
          onOpenProviderModal={() => setProviderModalOpen(true)}
          showProviderConfig={showProviderConfig}
          streamVaultHash={resolvedVaultHash}
          payrollGuardHash={SANDBOX_GUARD_HASH}
        />
      ) : (
        <div className="bg-machined flex min-h-screen flex-col bg-[var(--bg-canvas)] lg:flex-row">
          <Sidebar
            activeTab={route.tab}
            onSelectTab={navigateToDesk}
            onBackToLanding={navigateToLanding}
            mode={mode}
            network={providerConfig.network}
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
            streamVaultHash={resolvedVaultHash}
            payrollGuardHash={SANDBOX_GUARD_HASH}
            incomingCount={incomingStreams.length}
            outgoingCount={outgoingStreams.length}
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
              showProviderConfig={showProviderConfig}
              onRefreshLive={
                mode === "live"
                  ? () => void syncLiveChain(providerConfig)
                  : undefined
              }
              isSyncing={isSyncing}
            />

            <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-6 sm:px-6">
              {toast ? (
                <div
                  role="status"
                  className={`mb-5 flex items-start justify-between gap-3 rounded-[9px] border px-4 py-3 text-[13px] shadow-xs ${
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
                    className="rounded-sm p-0.5 opacity-70 hover:opacity-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : null}

              {route.tab === "streams" ? (
                <MyStreamsView
                  mode={mode}
                  connectedKeyHash={connectedKeyHash}
                  streams={incomingStreams}
                  receipts={receipts}
                  protocolPaused={protocolParams.pauseProtocol}
                  onClaimStream={handleClaimStream}
                  onOpenWalletModal={() => setWalletModalOpen(true)}
                  onSwitchToDemo={() => handleToggleMode("sandbox")}
                  busyStreamId={busyStreamId}
                />
              ) : route.tab === "payroll" ? (
                <PayrollTreasuryView
                  mode={mode}
                  connectedAddress={wallet?.address}
                  connectedBalanceLovelace={wallet?.balanceLovelace}
                  streams={outgoingStreams}
                  treasury={treasury}
                  protocolParams={protocolParams}
                  onCreateStreams={handleCreateStreams}
                  onCancelEarly={handleCancelEarly}
                  onDepositTreasury={handleDepositTreasury}
                  onSimulateSiphon={handleSimulateSiphon}
                />
              ) : (
                <AnalyticsRunwayView
                  streams={outgoingStreams}
                  treasury={
                    mode === "live"
                      ? {
                          ...treasury,
                          lovelaceBalance: wallet?.balanceLovelace ?? 0n,
                        }
                      : treasury
                  }
                />
              )}
            </main>
          </div>
        </div>
      )}

      <WalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        connected={wallet}
        onConnected={(w) => {
          setWallet(w);
          setToast({
            tone: "success",
            title: `${t.toasts.walletConnectedPrefix} ${w.name}`,
            detail: `${formatShortHash(w.address, 10, 6)} · ${t.toasts.walletConnectedSuffix}`,
          });
        }}
        onDisconnect={() => {
          setWallet(null);
          setToast({
            tone: "info",
            title: t.toasts.walletDisconnectedTitle,
            detail: t.toasts.walletDisconnectedDetail,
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
    </>
  );
}

export default App;
