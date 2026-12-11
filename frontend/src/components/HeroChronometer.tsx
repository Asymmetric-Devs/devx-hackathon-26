import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import {
  formatLovelaceAsAda,
  vestedQuantity,
} from "devx-hackathon-26-off-chain";

import { useI18n } from "../i18n";

const TOTAL_LOVELACE = 5_000_000_000n; // 5,000 ADA monthly payroll stream
const DURATION_DAYS = 30;
const CLIFF_DAY = 5;
const DAY_MS = 86_400_000;
const TOTAL_DURATION_MS = DURATION_DAYS * DAY_MS;

type HeroChronometerProps = {
  onLaunchDesk: () => void;
};

export function HeroChronometer({ onLaunchDesk }: HeroChronometerProps) {
  const { t, locale } = useI18n();
  // Start scrubbed at Day 11.4 so the user sees live streaming immediately
  const [dayOffset, setDayOffset] = useState<number>(11.4);
  const [liveMsTick, setLiveMsTick] = useState<number>(0);

  useEffect(() => {
    const start = Date.now();
    const id = window.setInterval(() => {
      setLiveMsTick(Date.now() - start);
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  const elapsedMs = Math.min(
    TOTAL_DURATION_MS,
    Math.max(0, Math.round(dayOffset * DAY_MS) + liveMsTick),
  );
  const isBeforeCliff = elapsedMs < CLIFF_DAY * DAY_MS;
  const isComplete = elapsedMs >= TOTAL_DURATION_MS;

  const vestedLovelace = vestedQuantity(
    TOTAL_LOVELACE,
    0,
    TOTAL_DURATION_MS,
    elapsedMs,
  );
  const claimableLovelace = isBeforeCliff ? 0n : vestedLovelace;
  const employerRefund = TOTAL_LOVELACE - claimableLovelace;
  const progressPct = Math.min(100, (elapsedMs / TOTAL_DURATION_MS) * 100);
  const ratePerSec = TOTAL_LOVELACE / BigInt(DURATION_DAYS * 86_400);

  const fmtAda = (lovelace: bigint, decimals = 2) =>
    Number(formatLovelaceAsAda(lovelace)).toLocaleString(
      locale === "es" ? "es-AR" : "en-US",
      {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      },
    );

  return (
    <div className="relative rounded-sm border border-[var(--border-on-dark)] bg-[var(--bg-contrast)] p-5 text-[var(--ink-on-dark)] shadow-2xl">
      {/* Dosel/Sunline-inspired instrument viewfinder corner brackets */}
      <span className="pointer-events-none absolute top-2 left-2 h-2.5 w-2.5 border-t border-l border-[#34e5a4]/70" />
      <span className="pointer-events-none absolute top-2 right-2 h-2.5 w-2.5 border-t border-r border-[#34e5a4]/70" />
      <span className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 border-b border-l border-[#34e5a4]/70" />
      <span className="pointer-events-none absolute right-2 bottom-2 h-2.5 w-2.5 border-r border-b border-[#34e5a4]/70" />

      {/* Top Telemetry Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-on-dark)] pb-3 font-mono-tabular text-[11px]">
        <span className="inline-flex items-center gap-2 tracking-[0.08em] text-[var(--ink-on-dark-muted)] uppercase">
          <span className="live-dot h-2 w-2 rounded-full bg-[#34e5a4]" />
          {t.landing.chronoHeader}
        </span>
        <span className="font-semibold text-[#34e5a4]">
          +{formatLovelaceAsAda(ratePerSec)} {t.common.perSec}
        </span>
      </div>

      {/* Live Animated SVG Stream Conduit */}
      <div className="mt-4 rounded-sm border border-[var(--border-on-dark)] bg-[var(--bg-contrast-2)] px-3.5 py-3">
        <svg
          viewBox="0 0 420 56"
          className="h-auto w-full"
          role="img"
          aria-label="Continuous ADA stream conduit from SmartWallet through stream_vault to Contributor"
        >
          <rect
            x="2"
            y="10"
            width="116"
            height="36"
            rx="2"
            fill="#0b101b"
            stroke="rgba(244,240,230,0.2)"
          />
          <text
            x="60"
            y="25"
            textAnchor="middle"
            fill="#98a4b8"
            fontSize="8.5"
            fontFamily="JetBrains Mono, monospace"
          >
            SMARTWALLET
          </text>
          <text
            x="60"
            y="38"
            textAnchor="middle"
            fill="#f4f0e6"
            fontSize="10"
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
          >
            5,000 ADA
          </text>

          <line
            x1="118"
            y1="28"
            x2="162"
            y2="28"
            stroke="rgba(244,240,230,0.18)"
            strokeWidth="2"
          />
          <line
            x1="118"
            y1="28"
            x2="162"
            y2="28"
            stroke="#34e5a4"
            strokeWidth="2"
            className="stream-flow-line"
          />

          <rect
            x="162"
            y="6"
            width="102"
            height="44"
            rx="2"
            fill="rgba(52,229,164,0.1)"
            stroke="#34e5a4"
          />
          <text
            x="213"
            y="24"
            textAnchor="middle"
            fill="#34e5a4"
            fontSize="8.5"
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
          >
            STREAM_VAULT
          </text>
          <text
            x="213"
            y="38"
            textAnchor="middle"
            fill="#f4f0e6"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            {progressPct.toFixed(1)}% NFT
          </text>

          <line
            x1="264"
            y1="28"
            x2="306"
            y2="28"
            stroke="rgba(244,240,230,0.18)"
            strokeWidth="2"
          />
          <line
            x1="264"
            y1="28"
            x2="306"
            y2="28"
            stroke={isBeforeCliff ? "#fbbf24" : "#34e5a4"}
            strokeWidth="2"
            className="stream-flow-line"
          />

          <rect
            x="306"
            y="10"
            width="112"
            height="36"
            rx="2"
            fill="#0b101b"
            stroke={isBeforeCliff ? "#fbbf24" : "rgba(52,229,164,0.45)"}
          />
          <text
            x="362"
            y="25"
            textAnchor="middle"
            fill="#98a4b8"
            fontSize="8.5"
            fontFamily="JetBrains Mono, monospace"
          >
            BENEFICIARY
          </text>
          <text
            x="362"
            y="38"
            textAnchor="middle"
            fill={isBeforeCliff ? "#fbbf24" : "#34e5a4"}
            fontSize="10"
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
          >
            {fmtAda(claimableLovelace, 1)} ADA
          </text>
        </svg>
      </div>

      {/* Giant Live Ticking BigInt Readout */}
      <div className="mt-4">
        <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-on-dark-muted)]">
          <span>{t.landing.chronoAccruedLabel}</span>
          <span
            className={`rounded-sm px-1.5 py-0.5 font-mono-tabular text-[10.5px] font-semibold ${
              isBeforeCliff
                ? "bg-amber-500/15 text-amber-300"
                : isComplete
                  ? "bg-emerald-500/15 text-[#34e5a4]"
                  : "bg-[#34e5a4]/15 text-[#34e5a4]"
            }`}
          >
            {isBeforeCliff
              ? t.landing.chronoStatusPreCliff
              : isComplete
                ? t.landing.chronoStatusComplete
                : t.landing.chronoStatusStreaming}
          </span>
        </div>
        <div className="font-mono-tabular mt-1.5 text-[30px] leading-none font-semibold tracking-[-0.03em] text-[#34e5a4] sm:text-[34px]">
          {formatLovelaceAsAda(claimableLovelace)}{" "}
          <span className="text-[14px] font-medium text-[var(--ink-on-dark-muted)]">
            ADA
          </span>
        </div>
      </div>

      {/* Interactive Time-Travel Scrubber */}
      <div className="mt-4 rounded-sm border border-[var(--border-on-dark)] bg-[var(--bg-contrast-2)] p-3.5">
        <div className="flex items-center justify-between font-mono-tabular text-[11px]">
          <span className="text-[var(--ink-on-dark-muted)]">
            {t.landing.chronoScrubLabel}
          </span>
          <span className="font-semibold text-[var(--ink-on-dark)]">
            {t.landing.chronoDay} {dayOffset.toFixed(1)} {t.landing.chronoOf30}
          </span>
        </div>

        <div className="relative mt-2.5">
          <input
            type="range"
            min={0}
            max={DURATION_DAYS}
            step={0.1}
            value={dayOffset}
            aria-label={t.landing.chronoScrubLabel}
            onChange={(e) => setDayOffset(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-[#d7f562]"
          />
          <div className="mt-1.5 flex justify-between font-mono-tabular text-[10px] text-[var(--ink-on-dark-muted)]">
            <span>0d</span>
            <span className="text-amber-300">▲ {t.landing.chronoCliffNote}</span>
            <span>15d</span>
            <span>30d</span>
          </div>
        </div>

        {/* Live CancelEarly Atomic Split Preview */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-[var(--border-on-dark)] pt-3 text-[11.5px]">
          <div>
            <div className="text-[10.5px] text-[var(--ink-on-dark-muted)]">
              {t.landing.chronoPayoutLabel}
            </div>
            <div className="font-mono-tabular mt-0.5 text-[14px] font-semibold text-[#34e5a4]">
              {fmtAda(claimableLovelace)} ADA
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10.5px] text-[var(--ink-on-dark-muted)]">
              {t.landing.chronoRefundLabel}
            </div>
            <div className="font-mono-tabular mt-0.5 text-[14px] font-semibold text-[var(--ink-on-dark)]">
              {fmtAda(employerRefund)} ADA
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onLaunchDesk}
        className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-[#d7f562] px-4 py-2.5 text-[13px] font-bold text-[#0b101b] transition-colors hover:bg-[#c8ea4b]"
      >
        <span>{t.landing.chronoCta}</span>
        <ArrowUpRight className="h-4 w-4" />
      </button>
    </div>
  );
}
