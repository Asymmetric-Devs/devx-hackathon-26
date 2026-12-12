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

/**
 * Machined-aluminum Swiss Chronograph instrument with live sweeping vermilion
 * second hand, Braun OLED BigInt aperture, and tactile crown presets.
 */
export function HeroChronometer({ onLaunchDesk }: HeroChronometerProps) {
  const { t, locale } = useI18n();
  const [dayOffset, setDayOffset] = useState<number>(12.0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [mountMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  const liveDeltaMs = Math.max(0, nowMs - mountMs);
  const elapsedMs = Math.min(
    TOTAL_DURATION_MS,
    Math.max(0, Math.round(dayOffset * DAY_MS) + liveDeltaMs),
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
  const progressRatio = Math.min(1, elapsedMs / TOTAL_DURATION_MS);
  const ratePerSec = TOTAL_LOVELACE / BigInt(DURATION_DAYS * 86_400);

  const secondAngle = ((nowMs % 60_000) / 60_000) * 360;
  const vestingAngle = progressRatio * 360;
  const cliffAngle = (CLIFF_DAY / DURATION_DAYS) * 360;

  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const arcOffset = circumference * (1 - progressRatio);

  const formattedClaimable = formatLovelaceAsAda(claimableLovelace);
  const [claimWhole, claimFrac] = formattedClaimable.split(".");

  const fmtAda = (lovelace: bigint, decimals = 2) =>
    Number(formatLovelaceAsAda(lovelace)).toLocaleString(
      locale === "es" ? "es-AR" : "en-US",
      {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      },
    );

  const ticks = Array.from({ length: 60 }, (_, i) => i);
  const dayMarkers = [0, 5, 10, 15, 20, 25];

  return (
    <div className="instrument-shell overflow-hidden">
      {/* Top Machined Bezel Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-5 py-3 font-mono-tabular text-[10.5px]">
        <span className="inline-flex items-center gap-2 tracking-[0.1em] text-[var(--ink-secondary)] uppercase">
          <span className="live-dot h-2 w-2 rounded-full bg-[var(--accent-chrono)]" />
          {t.landing.chronoHeader}
        </span>
        <span className="rounded-[4px] bg-[var(--accent-chrono-bg)] px-2 py-0.5 font-semibold text-[var(--accent-chrono)]">
          +{formatLovelaceAsAda(ratePerSec)} {t.common.perSec}
        </span>
      </div>

      {/* Tactile Mechanical Dial Stage */}
      <div className="flex flex-col items-center justify-center bg-[var(--bg-surface)] px-5 py-5">
        <div className="relative w-full max-w-[238px]">
          <svg
            viewBox="0 0 280 280"
            className="h-auto w-full drop-shadow-[0_6px_18px_rgba(17,17,18,0.08)] select-none"
            role="img"
            aria-label="Live Swiss mechanical chronograph showing continuous ADA linear vesting"
          >
            <defs>
              <linearGradient id="bezelRing" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--bg-surface)" />
                <stop offset="100%" stopColor="var(--bg-subtle)" />
              </linearGradient>
            </defs>

            {/* Outer machined aluminum case */}
            <circle
              cx="140"
              cy="140"
              r="135"
              fill="url(#bezelRing)"
              stroke="var(--border-strong)"
              strokeWidth="1.5"
            />
            <circle
              cx="140"
              cy="140"
              r="126"
              fill="var(--bg-surface)"
              stroke="var(--border-hairline)"
              strokeWidth="1"
            />

            {/* Vesting progress circular track */}
            <circle
              cx="140"
              cy="140"
              r={radius}
              fill="none"
              stroke="var(--border-hairline)"
              strokeWidth="6"
            />
            <circle
              cx="140"
              cy="140"
              r={radius}
              fill="none"
              stroke={
                isBeforeCliff ? "var(--accent-amber)" : "var(--ink-primary)"
              }
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={arcOffset}
              transform="rotate(-90 140 140)"
            />

            {/* 60 perimeter etched watch ticks */}
            {ticks.map((i) => {
              const isMajor = i % 5 === 0;
              const angle = i * 6;
              return (
                <line
                  key={i}
                  x1="140"
                  y1={isMajor ? 21 : 25}
                  x2="140"
                  y2={isMajor ? 33 : 30}
                  stroke={isMajor ? "var(--ink-primary)" : "var(--ink-muted)"}
                  strokeWidth={isMajor ? "2" : "1"}
                  strokeLinecap="round"
                  transform={`rotate(${angle} 140 140)`}
                />
              );
            })}

            {/* Day index numerals */}
            {dayMarkers.map((d) => {
              const rad = (((d / DURATION_DAYS) * 360 - 90) * Math.PI) / 180;
              const x = 140 + Math.cos(rad) * 91;
              const y = 140 + Math.sin(rad) * 91 + 3.5;
              return (
                <text
                  key={d}
                  x={x}
                  y={y}
                  textAnchor="middle"
                  fill={
                    d === CLIFF_DAY ? "var(--accent-amber)" : "var(--ink-muted)"
                  }
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {d === 0 ? "30" : String(d).padStart(2, "0")}
                </text>
              );
            })}

            {/* Cliff detent triangle at Day 5 */}
            <polygon
              points="140,22 136,14 144,14"
              fill="var(--accent-amber)"
              transform={`rotate(${cliffAngle} 140 140)`}
            />

            {/* Minimal caliber stamp */}
            <text
              x="140"
              y="98"
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="7.5"
              letterSpacing="1.8"
              fontFamily="IBM Plex Mono, monospace"
            >
              CARDANOSTREAM
            </text>
            <text
              x="140"
              y="188"
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="7.5"
              letterSpacing="1.4"
              fontFamily="IBM Plex Mono, monospace"
            >
              CAL. V3 · 5,000 ADA
            </text>

            {/* Primary vesting cycle baton hand */}
            <g transform={`rotate(${vestingAngle} 140 140)`}>
              <line
                x1="140"
                y1="156"
                x2="140"
                y2="58"
                stroke="var(--ink-primary)"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </g>

            {/* Iconic Swiss Vermilion sweeping second hand */}
            <g transform={`rotate(${secondAngle} 140 140)`}>
              <line
                x1="140"
                y1="164"
                x2="140"
                y2="46"
                stroke="var(--accent-chrono)"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <circle
                cx="140"
                cy="48"
                r="4.5"
                fill="var(--accent-chrono)"
              />
            </g>

            {/* Center jewel pinion */}
            <circle cx="140" cy="140" r="5" fill="var(--ink-primary)" />
            <circle cx="140" cy="140" r="2" fill="var(--bg-surface)" />
          </svg>
        </div>
      </div>

      {/* Braun OLED Recessed BigInt Readout */}
      <div className="mx-4 rounded-[10px] bg-[var(--bg-contrast)] px-4 py-3.5 text-[var(--ink-on-dark)]">
        <div className="flex items-center justify-between font-mono-tabular text-[10px]">
          <span className="tracking-[0.1em] text-[var(--ink-on-dark-muted)] uppercase">
            {t.landing.chronoAccruedLabel}
          </span>
          <span
            className={`rounded-[4px] px-1.5 py-0.5 font-semibold tracking-[0.06em] uppercase ${
              isBeforeCliff
                ? "bg-amber-500/20 text-amber-300"
                : "bg-[var(--accent-chrono)]/20 text-[var(--accent-chrono)]"
            }`}
          >
            {isBeforeCliff
              ? t.landing.chronoStatusPreCliff
              : isComplete
                ? t.landing.chronoStatusComplete
                : t.landing.chronoStatusStreaming}
          </span>
        </div>
        <div className="font-mono-tabular mt-1.5 text-[26px] leading-none font-semibold tracking-[-0.03em]">
          <span>{Number(claimWhole).toLocaleString("en-US")}</span>
          <span className="text-[var(--accent-chrono)]">.{claimFrac}</span>
          <span className="ml-1.5 text-[12px] font-medium text-[var(--ink-on-dark-muted)]">
            ADA
          </span>
        </div>
      </div>

      {/* Tactile Mechanical Crown Controls */}
      <div className="space-y-3 p-4">
        <div>
          <div className="flex items-center justify-between font-mono-tabular text-[11px]">
            <span className="text-[var(--ink-muted)] uppercase">
              {t.landing.chronoScrubLabel}
            </span>
            <span className="font-semibold text-[var(--ink-primary)]">
              {t.landing.chronoDay} {dayOffset.toFixed(1)} {t.landing.chronoOf30}
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={DURATION_DAYS}
            step={0.1}
            value={dayOffset}
            aria-label={t.landing.chronoScrubLabel}
            onChange={(e) => setDayOffset(Number(e.target.value))}
            className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--border-hairline)] accent-[var(--accent-chrono)]"
          />

          <div className="mt-2.5 grid grid-cols-3 gap-1.5 font-mono-tabular text-[10.5px]">
            {[
              { label: t.landing.chronoPresetCliff, day: 3 },
              { label: t.landing.chronoPresetMid, day: 12 },
              { label: t.landing.chronoPresetEnd, day: 27 },
            ].map((p) => {
              const active = Math.abs(dayOffset - p.day) < 0.6;
              return (
                <button
                  key={p.day}
                  type="button"
                  onClick={() => setDayOffset(p.day)}
                  className={`rounded-[6px] border px-2 py-1.5 font-semibold transition-all ${
                    active
                      ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Atomic Split Two-Cell Readout */}
        <div className="grid grid-cols-2 gap-2 text-[11.5px]">
          <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
            <div className="font-mono-tabular text-[9.5px] text-[var(--ink-muted)] uppercase">
              {t.landing.chronoPayoutLabel}
            </div>
            <div className="font-mono-tabular mt-0.5 text-[14.5px] font-semibold text-[var(--accent-chrono)]">
              {fmtAda(claimableLovelace)} ADA
            </div>
          </div>
          <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-right">
            <div className="font-mono-tabular text-[9.5px] text-[var(--ink-muted)] uppercase">
              {t.landing.chronoRefundLabel}
            </div>
            <div className="font-mono-tabular mt-0.5 text-[14.5px] font-semibold text-[var(--ink-primary)]">
              {fmtAda(employerRefund)} ADA
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onLaunchDesk}
          className="inline-flex w-full items-center justify-between rounded-[8px] bg-[var(--accent-chrono)] px-4 py-3 font-mono-tabular text-[12px] font-semibold tracking-[0.06em] text-white uppercase shadow-xs transition-all hover:-translate-y-0.5 hover:bg-[var(--accent-chrono-hover)]"
        >
          <span>{t.landing.chronoCta}</span>
          <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
