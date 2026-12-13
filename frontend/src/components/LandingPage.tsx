import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  ExternalLink,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import {
  computeStreamSnapshot,
  formatLovelaceAsAda,
  type StreamProtocolParams,
} from "devx-hackathon-26-off-chain";

import { useI18n } from "../i18n";
import {
  formatShortHash,
  PREPROD_SETTINGS_ADDRESS,
  PREPROD_STREAM_VAULT_ADDRESS,
} from "../lib/cardano";
import type { ActiveTab, AppMode, LabeledStream } from "../types";
import { HeroChronometer } from "./HeroChronometer";
import { BrandMark, ThemeLangControls } from "./ThemeLangControls";

type LandingPageProps = {
  mode: AppMode;
  network: string;
  streams: LabeledStream[];
  protocolParams: StreamProtocolParams;
  isSyncing: boolean;
  onLaunchDesk: (tab?: ActiveTab) => void;
  onOpenProviderModal: () => void;
  showProviderConfig?: boolean;
  streamVaultHash: string;
  payrollGuardHash: string;
};

function formatAdaDisplay(lovelace: bigint, locale: string, decimals = 2): string {
  const num = Number(formatLovelaceAsAda(lovelace));
  return num.toLocaleString(locale === "es" ? "es-AR" : "en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function LandingPage({
  mode,
  network,
  streams,
  protocolParams,
  isSyncing,
  onLaunchDesk,
  onOpenProviderModal,
  showProviderConfig = true,
  streamVaultHash,
  payrollGuardHash,
}: LandingPageProps) {
  const { t, locale } = useI18n();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const hasLiveTicker = useMemo(
    () =>
      streams.some(
        (s) =>
          nowMs >= s.datum.startTime &&
          nowMs < s.datum.endTime &&
          BigInt(
            s.utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ??
              "0",
          ) > 0n,
      ),
    [streams, nowMs],
  );

  useEffect(() => {
    setNowMs(Date.now());
  }, [streams]);

  useEffect(() => {
    if (!hasLiveTicker) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasLiveTicker]);

  const protocolTotals = useMemo(() => {
    let lockedLovelace = 0n;
    let totalCommittedLovelace = 0n;
    let vestedLovelace = 0n;
    let withdrawnLovelace = 0n;
    let claimableLovelace = 0n;
    let unvestedLovelace = 0n;
    let ratePerSecLovelace = 0n;

    for (const s of streams) {
      const snap = computeStreamSnapshot(
        s.datum,
        s.utxo.output.amount,
        nowMs,
      );
      lockedLovelace += snap.currentLovelace;
      totalCommittedLovelace += snap.totalLovelace;
      vestedLovelace += snap.vestedLovelace;
      withdrawnLovelace += snap.withdrawnLovelace;
      claimableLovelace += snap.claimableLovelace;
      unvestedLovelace += snap.unvestedLovelace;
      if (!snap.isComplete && nowMs >= s.datum.startTime) {
        ratePerSecLovelace += snap.ratePerSecondLovelace;
      }
    }

    return {
      lockedLovelace,
      totalCommittedLovelace,
      vestedLovelace,
      withdrawnLovelace,
      claimableLovelace,
      unvestedLovelace,
      ratePerSecLovelace,
    };
  }, [streams, nowMs]);

  const feePct = (protocolParams.feeBps / 100).toFixed(2);

  const modules: Array<{
    num: string;
    title: string;
    desc: string;
    cta: string;
    tab: ActiveTab;
    tag: string;
    badge: string;
  }> = [
    {
      num: "01",
      title: t.landing.mod1Title,
      desc: t.landing.mod1Desc,
      cta: t.landing.mod1Cta,
      tab: "streams",
      tag: t.landing.mod1Tag,
      badge: t.landing.mod1Badge,
    },
    {
      num: "02",
      title: t.landing.mod2Title,
      desc: t.landing.mod2Desc,
      cta: t.landing.mod2Cta,
      tab: "payroll",
      tag: t.landing.mod2Tag,
      badge: t.landing.mod2Badge,
    },
    {
      num: "03",
      title: t.landing.mod3Title,
      desc: t.landing.mod3Desc,
      cta: t.landing.mod3Cta,
      tab: "analytics",
      tag: t.landing.mod3Tag,
      badge: t.landing.mod3Badge,
    },
  ];

  const tickerContent = [...t.landing.tickerItems, ...t.landing.tickerItems];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Crisp Frosted Single-Row Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/88 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-[1320px] items-center justify-between gap-4 px-5 sm:px-8">
          <a
            href="#/"
            className="flex shrink-0 items-center gap-2.5 text-[var(--ink-primary)] no-underline"
          >
            <BrandMark />
            <span className="font-display text-[17px] font-bold tracking-[-0.03em]">
              CardanoStream
            </span>
            <span className="hidden rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold tracking-[0.08em] text-[var(--ink-muted)] sm:inline-block">
              CAL. V3
            </span>
          </a>

          <nav className="hidden items-center gap-7 font-mono-tabular text-[11.5px] font-medium tracking-[0.06em] whitespace-nowrap text-[var(--ink-secondary)] uppercase lg:flex">
            <a
              href="#specs"
              className="transition-colors hover:text-[var(--accent-chrono)]"
            >
              [01] {t.landing.navArchitecture}
            </a>
            <a
              href="#how-it-works"
              className="transition-colors hover:text-[var(--accent-chrono)]"
            >
              [02] {t.landing.navHow}
            </a>
            <a
              href="#modules"
              className="transition-colors hover:text-[var(--accent-chrono)]"
            >
              [03] {t.landing.navModules}
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <ThemeLangControls />
            <button
              type="button"
              onClick={() => onLaunchDesk("streams")}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[6px] bg-[var(--ink-primary)] px-3.5 py-1.5 font-mono-tabular text-[11.5px] font-semibold tracking-[0.05em] whitespace-nowrap text-[var(--bg-surface)] uppercase transition-colors hover:bg-[var(--accent-chrono)] hover:text-white"
            >
              <span>{t.common.launchDesk}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Machined Aluminum Hero Showcase */}
      <section className="bg-machined border-b border-[var(--border-hairline)]">
        <div className="mx-auto grid max-w-[1320px] grid-cols-1 items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-12 lg:py-16">
          {/* Left Editorial Statement + Spec Strip */}
          <div className="flex flex-col justify-between lg:col-span-7">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 shadow-2xs">
                <span className="spec-label">{t.landing.heroKicker}</span>
              </div>

              <h1 className="font-display mt-6 text-[42px] leading-[0.98] font-bold tracking-[-0.045em] text-[var(--ink-primary)] sm:text-[58px] lg:text-[64px]">
                {t.landing.heroLine1}
                <span className="text-[var(--accent-chrono)]">.</span>
              </h1>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular text-[13px] font-semibold tracking-[0.02em] text-[var(--ink-primary)]">
                <span className="text-[var(--accent-chrono)]">
                  {t.landing.heroItalic}
                </span>
                <span className="text-[var(--ink-muted)]">/</span>
                <span>{t.landing.heroHighlight}</span>
              </div>

              <p className="mt-5 max-w-xl text-[15.5px] leading-[1.68] text-[var(--ink-secondary)]">
                {t.landing.heroSub}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onLaunchDesk("streams")}
                  className="inline-flex items-center gap-2 rounded-[8px] bg-[var(--accent-chrono)] px-6 py-3 font-mono-tabular text-[12.5px] font-semibold tracking-[0.06em] text-white uppercase shadow-xs transition-all hover:-translate-y-0.5 hover:bg-[var(--accent-chrono-hover)]"
                >
                  <span>{t.landing.heroPrimaryCta}</span>
                  <ArrowUpRight className="h-4 w-4" />
                </button>

                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-3 font-mono-tabular text-[12.5px] font-semibold tracking-[0.06em] text-[var(--ink-primary)] uppercase transition-colors hover:bg-[var(--bg-subtle)]"
                >
                  <span>{t.landing.heroSecondaryCta}</span>
                  <ArrowDown className="h-4 w-4" />
                </a>
              </div>
            </div>

            {/* Machined 4-Cell Spec Strip */}
            <div
              id="specs"
              className="panel-chassis mt-10 grid grid-cols-2 divide-y divide-[var(--border-hairline)] overflow-hidden sm:grid-cols-4 sm:divide-x sm:divide-y-0"
            >
              {[
                { val: t.landing.metric1Val, label: t.landing.metric1Label },
                { val: t.landing.metric2Val, label: t.landing.metric2Label },
                { val: t.landing.metric3Val, label: t.landing.metric3Label },
                { val: t.landing.metric4Val, label: t.landing.metric4Label },
              ].map((m, idx) => (
                <div
                  key={m.val}
                  className={`p-4 ${idx % 2 === 1 ? "border-l border-[var(--border-hairline)] sm:border-l-0" : ""}`}
                >
                  <div className="font-mono-tabular text-[21px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)]">
                    {m.val}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug text-[var(--ink-muted)]">
                    {m.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Live Machined Chronograph Instrument */}
          <div className="lg:col-span-5">
            <HeroChronometer onLaunchDesk={() => onLaunchDesk("streams")} />
          </div>
        </div>
      </section>

      {/* Dark Caliber Telemetry Strip */}
      <div className="overflow-hidden border-b border-[var(--border-on-dark)] bg-[var(--bg-contrast)] py-2.5 text-[var(--ink-on-dark)]">
        <div className="ticker-track font-mono-tabular text-[11px] font-medium tracking-[0.1em]">
          {tickerContent.map((item, i) => (
            <span
              key={`${item}-${i}`}
              className="inline-flex items-center gap-4 pr-8 whitespace-nowrap"
            >
              <span>{item}</span>
              <span
                className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent-chrono)]"
                aria-hidden="true"
              />
            </span>
          ))}
        </div>
      </div>

      {/* Live Global Protocol Telemetry */}
      <section className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
        <div className="mx-auto max-w-[1320px] px-5 py-8 sm:px-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="live-dot h-2 w-2 rounded-full bg-[var(--accent-chrono)]" />
              <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.1em] text-[var(--ink-primary)] uppercase">
                {mode === "live"
                  ? locale === "es"
                    ? `TELEMETRÍA GLOBAL ON-CHAIN · CARDANO ${network}`
                    : `LIVE PROTOCOL TELEMETRY · CARDANO ${network}`
                  : locale === "es"
                    ? "RESUMEN GLOBAL DEL PROTOCOLO · MODO DEMO"
                    : "PROTOCOL TELEMETRY · DEMO SNAPSHOT"}
              </span>
              <span className="rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-[var(--ink-secondary)]">
                {feePct}% ·{" "}
                {protocolParams.pauseProtocol
                  ? locale === "es"
                    ? "Pausado"
                    : "Paused"
                  : t.topbar.settingsLive}
              </span>
              {isSyncing ? (
                <span className="inline-flex items-center gap-1 font-mono-tabular text-[10.5px] text-[var(--ink-muted)]">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  <span>{locale === "es" ? "Sincronizando..." : "Syncing..."}</span>
                </span>
              ) : null}
            </div>

            {mode === "live" ? (
              <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[10.5px]">
                <a
                  href={`https://preprod.cardanoscan.io/address/${PREPROD_STREAM_VAULT_ADDRESS}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                >
                  <span>stream_vault</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={`https://preprod.cardanoscan.io/address/${PREPROD_SETTINGS_ADDRESS}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                >
                  <span>Settings</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ) : null}
          </div>

          <div className="panel-chassis grid grid-cols-1 divide-y divide-[var(--border-hairline)] overflow-hidden sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            <div className="p-5">
              <div className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.06em] text-[var(--ink-muted)] uppercase">
                {locale === "es"
                  ? "Bloqueado en bóvedas ahora"
                  : "Locked in vaults now"}
              </div>
              <div className="font-mono-tabular mt-1.5 text-[25px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)]">
                {formatAdaDisplay(protocolTotals.lockedLovelace, locale, 2)}{" "}
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                  ADA
                </span>
              </div>
              <div className="font-mono-tabular mt-1 text-[11px] text-[var(--ink-secondary)]">
                {streams.length}{" "}
                {streams.length === 1
                  ? locale === "es"
                    ? "bóveda activa"
                    : "active vault"
                  : locale === "es"
                    ? "bóvedas activas"
                    : "active vaults"}{" "}
                · {locale === "es" ? "total comprometido" : "committed"}{" "}
                {formatAdaDisplay(protocolTotals.totalCommittedLovelace, locale, 0)}{" "}
                ADA
              </div>
            </div>

            <div className="p-5">
              <div className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.06em] text-[var(--ink-muted)] uppercase">
                {locale === "es" ? "Total devengado" : "Total accrued"}
              </div>
              <div className="font-mono-tabular mt-1.5 text-[25px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)]">
                {formatAdaDisplay(protocolTotals.vestedLovelace, locale, 2)}{" "}
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                  ADA
                </span>
              </div>
              <div className="font-mono-tabular mt-1 text-[11px] text-[var(--ink-secondary)]">
                {locale === "es" ? "Retirado on-chain:" : "Withdrawn on-chain:"}{" "}
                {formatAdaDisplay(protocolTotals.withdrawnLovelace, locale, 2)} ADA
              </div>
            </div>

            <div className="p-5">
              <div className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.06em] text-[var(--ink-muted)] uppercase">
                {locale === "es" ? "Disponible ahora" : "Claimable now"}
              </div>
              <div
                className={`font-mono-tabular mt-1.5 text-[25px] font-semibold tracking-[-0.03em] ${
                  protocolTotals.claimableLovelace > 0n
                    ? "text-[var(--accent-chrono)]"
                    : "text-[var(--ink-primary)]"
                }`}
              >
                {formatAdaDisplay(protocolTotals.claimableLovelace, locale, 6)}{" "}
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                  ADA
                </span>
              </div>
              <div className="font-mono-tabular mt-1 text-[11px] text-[var(--ink-secondary)]">
                {locale === "es"
                  ? "Devengado y listo para retirar"
                  : "Vested & ready for beneficiary claim"}
              </div>
            </div>

            <div className="p-5">
              <div className="font-mono-tabular text-[10.5px] font-semibold tracking-[0.06em] text-[var(--ink-muted)] uppercase">
                {locale === "es"
                  ? "Pendiente por devengar"
                  : "Pending unvested"}
              </div>
              <div className="font-mono-tabular mt-1.5 text-[25px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)]">
                {formatAdaDisplay(protocolTotals.unvestedLovelace, locale, 2)}{" "}
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                  ADA
                </span>
              </div>
              <div className="font-mono-tabular mt-1 text-[11px] text-[var(--ink-secondary)]">
                +{formatLovelaceAsAda(protocolTotals.ratePerSecLovelace)} ADA/s{" "}
                {locale === "es" ? "flujo activo" : "live flow rate"}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 01 — Problem Statement + Animated On-Chain Flow Diagram */}
      <section className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-[1320px] px-5 py-14 sm:px-8 lg:py-18">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <div className="spec-label">{t.landing.gapKicker}</div>
              <h2 className="font-display mt-4 text-[30px] leading-[1.06] font-bold tracking-[-0.035em] text-[var(--ink-primary)] sm:text-[42px]">
                {t.landing.gapTitleBefore}{" "}
                <span className="text-[var(--accent-chrono)]">
                  {t.landing.gapTitleItalic}
                </span>
              </h2>
            </div>
            <div className="space-y-3 text-[14.5px] leading-[1.65] text-[var(--ink-secondary)] lg:col-span-5">
              <p>{t.landing.gapBody}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                <span>· {t.landing.heroProof1}</span>
                <span>· {t.landing.heroProof2}</span>
              </div>
            </div>
          </div>

          {/* Live Animated Protocol Conduit Schematic */}
          <div className="mt-10 overflow-hidden rounded-[12px] border border-[var(--border-on-dark)] bg-[var(--bg-contrast)] px-5 py-5 text-[var(--ink-on-dark)]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[10.5px] text-[var(--ink-on-dark-muted)] uppercase">
              <span>
                {locale === "es"
                  ? "ESQUEMA DE LIQUIDACIÓN ON-CHAIN · PLUTUS V3"
                  : "ON-CHAIN SETTLEMENT SCHEMATIC · PLUTUS V3"}
              </span>
              <span className="text-[var(--accent-chrono)]">
                CIP-33 &lt; 16 KB · NON-CUSTODIAL
              </span>
            </div>
            <svg
              viewBox="0 0 920 88"
              className="h-auto w-full"
              role="img"
              aria-label="CardanoStream on-chain architecture flow"
            >
              {/* Node 1: Treasury */}
              <rect
                x="4"
                y="14"
                width="196"
                height="60"
                rx="8"
                fill="#1a1a1d"
                stroke="rgba(246,246,243,0.2)"
              />
              <text
                x="102"
                y="38"
                textAnchor="middle"
                fill="#9b9b96"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                {t.landing.flowNodes[0].kicker}
              </text>
              <text
                x="102"
                y="56"
                textAnchor="middle"
                fill="#f6f6f3"
                fontSize="11.5"
                fontWeight="600"
                fontFamily="Space Grotesk, sans-serif"
              >
                {t.landing.flowNodes[0].label}
              </text>

              <line
                x1="200"
                y1="44"
                x2="246"
                y2="44"
                stroke="rgba(246,246,243,0.2)"
                strokeWidth="2"
              />
              <line
                x1="200"
                y1="44"
                x2="246"
                y2="44"
                stroke="var(--accent-chrono)"
                strokeWidth="2"
                className="flow-track"
              />

              {/* Node 2: Payroll Guard */}
              <rect
                x="246"
                y="14"
                width="196"
                height="60"
                rx="8"
                fill="#1a1a1d"
                stroke="rgba(246,246,243,0.2)"
              />
              <text
                x="344"
                y="38"
                textAnchor="middle"
                fill="#9b9b96"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                {t.landing.flowNodes[1].kicker}
              </text>
              <text
                x="344"
                y="56"
                textAnchor="middle"
                fill="#f6f6f3"
                fontSize="11.5"
                fontWeight="600"
                fontFamily="Space Grotesk, sans-serif"
              >
                {t.landing.flowNodes[1].label}
              </text>

              <line
                x1="442"
                y1="44"
                x2="488"
                y2="44"
                stroke="rgba(246,246,243,0.2)"
                strokeWidth="2"
              />
              <line
                x1="442"
                y1="44"
                x2="488"
                y2="44"
                stroke="var(--accent-chrono)"
                strokeWidth="2"
                className="flow-track"
              />

              {/* Node 3: Stream Vault */}
              <rect
                x="488"
                y="10"
                width="196"
                height="68"
                rx="8"
                fill="rgba(230,50,24,0.14)"
                stroke="var(--accent-chrono)"
                strokeWidth="1.5"
              />
              <text
                x="586"
                y="36"
                textAnchor="middle"
                fill="var(--accent-chrono)"
                fontSize="9.5"
                fontWeight="600"
                fontFamily="IBM Plex Mono, monospace"
              >
                {t.landing.flowNodes[2].kicker}
              </text>
              <text
                x="586"
                y="56"
                textAnchor="middle"
                fill="#f6f6f3"
                fontSize="12"
                fontWeight="700"
                fontFamily="Space Grotesk, sans-serif"
              >
                {t.landing.flowNodes[2].label}
              </text>

              <line
                x1="684"
                y1="44"
                x2="730"
                y2="44"
                stroke="rgba(246,246,243,0.2)"
                strokeWidth="2"
              />
              <line
                x1="684"
                y1="44"
                x2="730"
                y2="44"
                stroke="var(--accent-chrono)"
                strokeWidth="2"
                className="flow-track"
              />

              {/* Node 4: Beneficiary */}
              <rect
                x="730"
                y="14"
                width="186"
                height="60"
                rx="8"
                fill="#1a1a1d"
                stroke="rgba(45,212,191,0.45)"
              />
              <text
                x="823"
                y="38"
                textAnchor="middle"
                fill="#2dd4bf"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                {t.landing.flowNodes[3].kicker}
              </text>
              <text
                x="823"
                y="56"
                textAnchor="middle"
                fill="#f6f6f3"
                fontSize="11.5"
                fontWeight="600"
                fontFamily="Space Grotesk, sans-serif"
              >
                {t.landing.flowNodes[3].label}
              </text>
            </svg>
          </div>
        </div>
      </section>

      {/* Section 02 — Sculpted 4-Step Caliber Mechanics */}
      <section
        id="how-it-works"
        className="bg-machined border-b border-[var(--border-hairline)]"
      >
        <div className="mx-auto max-w-[1320px] px-5 py-14 sm:px-8 lg:py-18">
          <div className="max-w-2xl">
            <div className="spec-label">{t.landing.howKicker}</div>
            <h2 className="font-display mt-3 text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[38px]">
              {t.landing.howTitle}
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {t.landing.steps.map((step) => (
              <article
                key={step.num}
                className="panel-chassis flex flex-col justify-between p-5 transition-all hover:-translate-y-0.5 hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                    <span className="font-mono-tabular text-[26px] leading-none font-semibold tracking-[-0.04em] text-[var(--ink-primary)]">
                      {step.num}
                    </span>
                    <span className="rounded-[4px] bg-[var(--accent-chrono-bg)] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold tracking-[0.06em] text-[var(--accent-chrono)] uppercase">
                      {step.tag}
                    </span>
                  </div>

                  <h3 className="font-display mt-4 text-[18px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-[13.5px] leading-[1.6] text-[var(--ink-secondary)]">
                    {step.desc}
                  </p>
                </div>

                <div className="mt-5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono-tabular text-[10.5px] text-[var(--ink-muted)]">
                  {step.rule}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Section 03 — Modern Swiss Departure-Board Modules Directory */}
      <section
        id="modules"
        className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]"
      >
        <div className="mx-auto max-w-[1320px] px-5 py-14 sm:px-8 lg:py-18">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <div className="spec-label">{t.landing.modulesKicker}</div>
              <h2 className="font-display mt-3 text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[38px]">
                {t.landing.modulesTitle}
              </h2>
            </div>
            <p className="max-w-md text-[14px] leading-relaxed text-[var(--ink-secondary)]">
              {t.landing.modulesSub}
            </p>
          </div>

          <div className="panel-chassis mt-8 divide-y divide-[var(--border-hairline)] overflow-hidden">
            {modules.map((m) => (
              <button
                key={m.tab}
                type="button"
                onClick={() => onLaunchDesk(m.tab)}
                className="group grid w-full grid-cols-1 items-center gap-4 px-6 py-6 text-left transition-all hover:bg-[var(--bg-contrast)] hover:text-[var(--ink-on-dark)] lg:grid-cols-12"
              >
                <div className="flex items-baseline gap-4 lg:col-span-4">
                  <span className="font-mono-tabular text-[13px] font-semibold text-[var(--accent-chrono)]">
                    [{m.num}]
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-[21px] font-bold tracking-[-0.025em]">
                        {m.title}
                      </span>
                      <span className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold text-[var(--ink-secondary)] group-hover:border-white/20 group-hover:bg-white/10 group-hover:text-white">
                        {m.badge}
                      </span>
                    </div>
                    <div className="font-mono-tabular mt-0.5 text-[10.5px] tracking-[0.08em] opacity-65">
                      {m.tag}
                    </div>
                  </div>
                </div>

                <p className="text-[14px] leading-relaxed opacity-80 lg:col-span-5">
                  {m.desc}
                </p>

                <div className="flex items-center justify-start lg:col-span-3 lg:justify-end">
                  <span className="inline-flex items-center gap-2 rounded-[6px] border border-current px-4 py-2 font-mono-tabular text-[11.5px] font-semibold tracking-[0.06em] uppercase transition-colors group-hover:border-[var(--accent-chrono)] group-hover:bg-[var(--accent-chrono)] group-hover:text-white">
                    <span>{m.cta}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Closing Broadsheet & Technical Colophon */}
      <section className="bg-[var(--bg-contrast)] text-[var(--ink-on-dark)]">
        <div className="mx-auto flex max-w-[1320px] flex-col items-start justify-between gap-8 px-5 py-14 sm:px-8 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="spec-label !text-[var(--ink-on-dark-muted)]">
              {t.landing.closingKicker}
            </div>
            <h2 className="font-display mt-3 text-[32px] leading-[1.06] font-bold tracking-[-0.035em] sm:text-[44px]">
              {t.landing.closingTitle}
            </h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-[var(--ink-on-dark-muted)]">
              {t.landing.closingSub}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onLaunchDesk("streams")}
              className="inline-flex items-center gap-2 rounded-[8px] bg-[var(--accent-chrono)] px-6 py-3 font-mono-tabular text-[12px] font-semibold tracking-[0.06em] text-white uppercase transition-all hover:-translate-y-0.5 hover:bg-[var(--accent-chrono-hover)]"
            >
              <span>{t.landing.closingPrimary}</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>

            {showProviderConfig ? (
              <button
                type="button"
                onClick={() => {
                  onLaunchDesk("streams");
                  onOpenProviderModal();
                }}
                className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--border-on-dark)] px-5 py-3 font-mono-tabular text-[12px] font-semibold tracking-[0.06em] text-[var(--ink-on-dark)] uppercase transition-colors hover:bg-white/10"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>{t.landing.closingSecondary}</span>
              </button>
            ) : null}
          </div>
        </div>

        <footer className="border-t border-[var(--border-on-dark)]">
          <div className="mx-auto flex max-w-[1320px] flex-col justify-between gap-4 px-5 py-6 font-mono-tabular text-[11px] text-[var(--ink-on-dark-muted)] sm:px-8 md:flex-row md:items-center">
            <div className="space-y-1">
              <div>{t.landing.footerStack}</div>
              <div>
                stream_vault (5,704 B): {formatShortHash(streamVaultHash, 12, 8)}{" "}
                · payroll_guard (3,782 B):{" "}
                {formatShortHash(payrollGuardHash, 12, 8)}
              </div>
            </div>
            <div className="text-[var(--ink-on-dark)]">
              {t.landing.footerTeam}
            </div>
          </div>
        </footer>
      </section>
    </div>
  );
}
