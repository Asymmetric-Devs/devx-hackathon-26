import { useMemo, useState } from "react";
import {
  formatLovelaceAsAda,
  type RunwayPoint,
} from "devx-hackathon-26-off-chain";

import { useI18n } from "../i18n";

type RunwayChartProps = {
  points: RunwayPoint[];
  runwayDays: number | null;
};

export function RunwayChart({ points, runwayDays }: RunwayChartProps) {
  const { t, locale } = useI18n();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const numLocale = locale === "es" ? "es-AR" : "en-US";

  const { maxVal, treasuryPath, treasuryArea, outflowPath, width, height, pad } =
    useMemo(() => {
      const w = 780;
      const h = 250;
      const p = { top: 18, right: 20, bottom: 32, left: 64 };
      const innerW = w - p.left - p.right;
      const innerH = h - p.top - p.bottom;

      let max = 1n;
      for (const pt of points) {
        if (pt.projectedTreasuryLovelace > max)
          max = pt.projectedTreasuryLovelace;
        if (pt.cumulativeOutflowLovelace > max)
          max = pt.cumulativeOutflowLovelace;
      }
      const maxNum = Number(max) / 1_000_000;
      const n = Math.max(1, points.length - 1);

      const xOf = (i: number) => p.left + (i / n) * innerW;
      const yOf = (lovelace: bigint) =>
        p.top + innerH - (Number(lovelace) / 1_000_000 / maxNum) * innerH;

      const tCoords = points.map((pt, i) => [
        xOf(i),
        yOf(pt.projectedTreasuryLovelace),
      ]);
      const oCoords = points.map((pt, i) => [
        xOf(i),
        yOf(pt.cumulativeOutflowLovelace),
      ]);

      const toLine = (coords: number[][]) =>
        coords
          .map(
            (c, i) =>
              `${i === 0 ? "M" : "L"}${c[0]!.toFixed(1)},${c[1]!.toFixed(1)}`,
          )
          .join(" ");

      const baseY = p.top + innerH;
      const tLine = toLine(tCoords);
      const tArea =
        tCoords.length > 0
          ? `${tLine} L${tCoords[tCoords.length - 1]![0]!.toFixed(1)},${baseY} L${tCoords[0]![0]!.toFixed(1)},${baseY} Z`
          : "";

      return {
        maxVal: maxNum,
        treasuryPath: tLine,
        treasuryArea: tArea,
        outflowPath: toLine(oCoords),
        width: w,
        height: h,
        pad: p,
      };
    }, [points]);

  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const n = Math.max(1, points.length - 1);
  const xOf = (i: number) => pad.left + (i / n) * innerW;
  const yOf = (lovelace: bigint) =>
    pad.top + innerH - (Number(lovelace) / 1_000_000 / maxVal) * innerH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const xTickIndices = [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n];
  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label={t.analytics.chartAria}
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const clamped = Math.max(pad.left, Math.min(width - pad.right, relX));
          const idx = Math.round(((clamped - pad.left) / innerW) * n);
          setHoverIdx(Math.max(0, Math.min(points.length - 1, idx)));
        }}
      >
        <defs>
          <linearGradient id="treasuryFill" x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor="var(--ink-primary)"
              stopOpacity="0.14"
            />
            <stop
              offset="100%"
              stopColor="var(--ink-primary)"
              stopOpacity="0.01"
            />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = pad.top + innerH * (1 - tick);
          const valAda = maxVal * tick;
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="var(--border-hairline)"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fill="var(--ink-muted)"
                fontSize="10.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                {valAda >= 1000
                  ? `${(valAda / 1000).toFixed(1)}k`
                  : valAda.toFixed(0)}
              </text>
            </g>
          );
        })}

        {xTickIndices.map((idx, tickPos) => {
          const pt = points[idx];
          if (!pt) return null;
          const anchor =
            tickPos === 0
              ? "start"
              : tickPos === xTickIndices.length - 1
                ? "end"
                : "middle";
          return (
            <text
              key={idx}
              x={xOf(idx)}
              y={height - 8}
              textAnchor={anchor}
              fill="var(--ink-muted)"
              fontSize="10.5"
              fontFamily="IBM Plex Mono, monospace"
            >
              {t.analytics.hoverDay} {pt.dayOffset} ({pt.dateIso.slice(5)})
            </text>
          );
        })}

        <path d={treasuryArea} fill="url(#treasuryFill)" />
        <path
          d={treasuryPath}
          fill="none"
          stroke="var(--ink-primary)"
          strokeWidth="2.25"
          strokeLinejoin="round"
        />
        <path
          d={outflowPath}
          fill="none"
          stroke="var(--accent-chrono)"
          strokeWidth="1.85"
          strokeDasharray="5 4"
          strokeLinejoin="round"
        />

        {runwayDays !== null && runwayDays <= n ? (
          <g>
            <line
              x1={xOf(runwayDays)}
              x2={xOf(runwayDays)}
              y1={pad.top}
              y2={pad.top + innerH}
              stroke="var(--accent-crimson)"
              strokeWidth="1.25"
              strokeDasharray="3 3"
            />
            <rect
              x={
                runwayDays > n * 0.65
                  ? xOf(runwayDays) - 134
                  : Math.min(xOf(runwayDays) + 4, width - 140)
              }
              y={pad.top + 2}
              width="128"
              height="18"
              rx="4"
              fill="var(--bg-surface)"
              stroke="var(--accent-crimson)"
              strokeWidth="1"
            />
            <text
              x={
                runwayDays > n * 0.65
                  ? xOf(runwayDays) - 70
                  : Math.min(xOf(runwayDays) + 68, width - 76)
              }
              y={pad.top + 14.5}
              textAnchor="middle"
              fill="var(--accent-crimson)"
              fontSize="10"
              fontWeight="600"
              fontFamily="IBM Plex Mono, monospace"
            >
              {t.analytics.depletionLabel} {runwayDays}
            </text>
          </g>
        ) : null}

        {activePoint && hoverIdx !== null ? (
          <g>
            <line
              x1={xOf(hoverIdx)}
              x2={xOf(hoverIdx)}
              y1={pad.top}
              y2={pad.top + innerH}
              stroke="var(--ink-muted)"
              strokeWidth="1"
            />
            <circle
              cx={xOf(hoverIdx)}
              cy={yOf(activePoint.projectedTreasuryLovelace)}
              r="4"
              fill="var(--ink-primary)"
              stroke="var(--bg-surface)"
              strokeWidth="1.5"
            />
            <circle
              cx={xOf(hoverIdx)}
              cy={yOf(activePoint.cumulativeOutflowLovelace)}
              r="3.5"
              fill="var(--accent-chrono)"
              stroke="var(--bg-surface)"
              strokeWidth="1.5"
            />
          </g>
        ) : null}
      </svg>

      {activePoint ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[12px]">
          <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
            {t.analytics.hoverDay} {activePoint.dayOffset} (
            {activePoint.dateIso})
          </span>
          <div className="flex flex-wrap gap-4">
            <span>
              {t.analytics.hoverTreasury}{" "}
              <strong className="font-mono-tabular text-[var(--ink-primary)]">
                {Number(
                  formatLovelaceAsAda(activePoint.projectedTreasuryLovelace),
                ).toLocaleString(numLocale, { maximumFractionDigits: 1 })}{" "}
                ADA
              </strong>
            </span>
            <span>
              {t.analytics.hoverPayroll}{" "}
              <strong className="font-mono-tabular text-[var(--accent-chrono)]">
                {Number(
                  formatLovelaceAsAda(activePoint.cumulativeOutflowLovelace),
                ).toLocaleString(numLocale, { maximumFractionDigits: 1 })}{" "}
                ADA
              </strong>
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
