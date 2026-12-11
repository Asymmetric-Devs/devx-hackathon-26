import {
  ArrowDown,
  ArrowUpRight,
  SlidersHorizontal,
} from "lucide-react";

import { useI18n } from "../i18n";
import { formatShortHash } from "../lib/cardano";
import type { ActiveTab } from "../types";
import { HeroChronometer } from "./HeroChronometer";
import { BrandMark, ThemeLangControls } from "./ThemeLangControls";

type LandingPageProps = {
  onLaunchDesk: (tab?: ActiveTab) => void;
  onOpenProviderModal: () => void;
  streamVaultHash: string;
  payrollGuardHash: string;
};

const STEP_INVARIANTS = [
  "period_spent + out <= cap(30d)",
  "net_out(W) <= net_in(V) + fee",
  "id = blake2b_256(seed_utxo)",
  "owed = vested(tx.upper_bound)",
] as const;

export function LandingPage({
  onLaunchDesk,
  onOpenProviderModal,
  streamVaultHash,
  payrollGuardHash,
}: LandingPageProps) {
  const { t } = useI18n();

  const modules: Array<{
    num: string;
    title: string;
    desc: string;
    cta: string;
    tab: ActiveTab;
    tag: string;
  }> = [
    {
      num: "01",
      title: t.landing.mod1Title,
      desc: t.landing.mod1Desc,
      cta: t.landing.mod1Cta,
      tab: "streams",
      tag: "CLAIM / NON-CUSTODIAL",
    },
    {
      num: "02",
      title: t.landing.mod2Title,
      desc: t.landing.mod2Desc,
      cta: t.landing.mod2Cta,
      tab: "payroll",
      tag: "SMARTWALLET + PAYROLL_GUARD",
    },
    {
      num: "03",
      title: t.landing.mod3Title,
      desc: t.landing.mod3Desc,
      cta: t.landing.mod3Cta,
      tab: "analytics",
      tag: "RUNWAY + ACCOUNTING CSV",
    },
  ];

  const tickerContent = [...t.landing.tickerItems, ...t.landing.tickerItems];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Exposed Swiss Structural Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--ink-primary)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <a
            href="#/"
            className="flex shrink-0 items-center gap-2.5 text-[var(--ink-primary)] no-underline"
          >
            <BrandMark />
            <span className="font-display text-[17px] font-bold tracking-[-0.03em]">
              CardanoStream
            </span>
            <span className="hidden border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold tracking-[0.08em] text-[var(--ink-muted)] sm:inline-block">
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
              className="inline-flex shrink-0 items-center gap-1.5 border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-3.5 py-1.5 font-mono-tabular text-[11.5px] font-semibold tracking-[0.05em] whitespace-nowrap text-[var(--bg-surface)] uppercase transition-colors hover:border-[var(--accent-chrono)] hover:bg-[var(--accent-chrono)] hover:text-white"
            >
              <span>{t.common.launchDesk}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Exposed Swiss Broadsheet Hero Grid */}
      <section className="border-b border-[var(--ink-primary)] bg-[var(--bg-surface)]">
        <div className="mx-auto grid max-w-[1320px] grid-cols-1 lg:grid-cols-12">
          {/* Left Editorial Broadsheet Column */}
          <div className="flex flex-col justify-between border-b border-[var(--border-hairline)] lg:col-span-7 lg:border-r lg:border-b-0">
            <div className="px-5 py-10 sm:px-8 lg:px-10 lg:py-14">
              <div className="spec-label">{t.landing.heroKicker}</div>

              <h1 className="font-display mt-6 text-[42px] leading-[0.98] font-bold tracking-[-0.045em] text-[var(--ink-primary)] sm:text-[58px] lg:text-[66px]">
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

              <p className="mt-5 max-w-xl text-[15.5px] leading-[1.65] text-[var(--ink-secondary)]">
                {t.landing.heroSub}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onLaunchDesk("streams")}
                  className="inline-flex items-center gap-2 border border-[var(--accent-chrono)] bg-[var(--accent-chrono)] px-6 py-3 font-mono-tabular text-[12.5px] font-semibold tracking-[0.06em] text-white uppercase transition-colors hover:bg-[var(--accent-chrono-hover)]"
                >
                  <span>{t.landing.heroPrimaryCta}</span>
                  <ArrowUpRight className="h-4 w-4" />
                </button>

                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2 border border-[var(--ink-primary)] bg-[var(--bg-surface)] px-5 py-3 font-mono-tabular text-[12.5px] font-semibold tracking-[0.06em] text-[var(--ink-primary)] uppercase transition-colors hover:bg-[var(--bg-canvas)]"
                >
                  <span>{t.landing.heroSecondaryCta}</span>
                  <ArrowDown className="h-4 w-4" />
                </a>
              </div>
            </div>

            {/* Exposed 4-Cell Caliber Spec Bar */}
            <div
              id="specs"
              className="grid grid-cols-2 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] sm:grid-cols-4"
            >
              {[
                { val: t.landing.metric1Val, label: t.landing.metric1Label },
                { val: t.landing.metric2Val, label: t.landing.metric2Label },
                { val: t.landing.metric3Val, label: t.landing.metric3Label },
                { val: t.landing.metric4Val, label: t.landing.metric4Label },
              ].map((m, idx) => (
                <div
                  key={m.val}
                  className={`p-4 sm:p-5 ${
                    idx > 0 ? "border-l border-[var(--border-hairline)]" : ""
                  } ${idx >= 2 ? "border-t border-[var(--border-hairline)] sm:border-t-0" : ""}`}
                >
                  <div className="font-mono-tabular text-[22px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)]">
                    {m.val}
                  </div>
                  <div className="mt-1.5 text-[11.5px] leading-snug text-[var(--ink-muted)]">
                    {m.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Live Swiss Mechanical Chronograph Cell */}
          <div className="lg:col-span-5">
            <HeroChronometer onLaunchDesk={() => onLaunchDesk("streams")} />
          </div>
        </div>
      </section>

      {/* Exposed Telemetry Tape Strip */}
      <div className="overflow-hidden border-b border-[var(--ink-primary)] bg-[var(--bg-contrast)] py-2.5 text-[var(--ink-on-dark)]">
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

      {/* Section 01 — Problem Statement Broadsheet */}
      <section className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
        <div className="mx-auto grid max-w-[1320px] grid-cols-1 gap-8 px-5 py-14 sm:px-8 lg:grid-cols-12 lg:items-end lg:py-18">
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
      </section>

      {/* Section 02 — Exposed 4-Column Mechanical Caliber Datasheet */}
      <section
        id="how-it-works"
        className="border-b border-[var(--ink-primary)] bg-[var(--bg-surface)]"
      >
        <div className="mx-auto max-w-[1320px]">
          <div className="border-b border-[var(--border-hairline)] px-5 py-10 sm:px-8">
            <div className="spec-label">{t.landing.howKicker}</div>
            <h2 className="font-display mt-3 text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[38px]">
              {t.landing.howTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] md:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            {t.landing.steps.map((step, i) => (
              <article
                key={step.num}
                className="flex flex-col justify-between p-6 sm:p-7"
              >
                <div>
                  <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-3">
                    <span className="font-mono-tabular text-[32px] leading-none font-semibold tracking-[-0.04em] text-[var(--ink-primary)]">
                      {step.num}
                    </span>
                    <span className="font-mono-tabular text-[10px] font-semibold tracking-[0.08em] text-[var(--accent-chrono)] uppercase">
                      {step.tag}
                    </span>
                  </div>

                  <h3 className="font-display mt-5 text-[19px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 text-[13.5px] leading-[1.6] text-[var(--ink-secondary)]">
                    {step.desc}
                  </p>
                </div>

                <div className="mt-6 border-t border-[var(--border-hairline)] pt-3 font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                  {STEP_INVARIANTS[i]}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Section 03 — Swiss Railway Departure-Board Instruments Directory */}
      <section
        id="modules"
        className="border-b border-[var(--ink-primary)] bg-[var(--bg-canvas)]"
      >
        <div className="mx-auto max-w-[1320px]">
          <div className="flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] px-5 py-10 sm:px-8 lg:flex-row lg:items-end">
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

          <div className="divide-y divide-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {modules.map((m) => (
              <button
                key={m.tab}
                type="button"
                onClick={() => onLaunchDesk(m.tab)}
                className="group grid w-full grid-cols-1 items-center gap-4 px-5 py-6 text-left transition-colors hover:bg-[var(--ink-primary)] hover:text-[var(--bg-surface)] sm:px-8 lg:grid-cols-12"
              >
                <div className="flex items-baseline gap-4 lg:col-span-4">
                  <span className="font-mono-tabular text-[13px] font-semibold text-[var(--accent-chrono)]">
                    [{m.num}]
                  </span>
                  <div>
                    <div className="font-display text-[22px] font-bold tracking-[-0.025em]">
                      {m.title}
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
                  <span className="inline-flex items-center gap-2 border border-current px-4 py-2 font-mono-tabular text-[11.5px] font-semibold tracking-[0.06em] uppercase transition-colors group-hover:border-[var(--accent-chrono)] group-hover:bg-[var(--accent-chrono)] group-hover:text-white">
                    <span>{m.cta}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Closing Broadsheet & Horological Colophon */}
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
              className="inline-flex items-center gap-2 border border-[var(--accent-chrono)] bg-[var(--accent-chrono)] px-6 py-3 font-mono-tabular text-[12px] font-semibold tracking-[0.06em] text-white uppercase transition-colors hover:bg-[var(--accent-chrono-hover)]"
            >
              <span>{t.landing.closingPrimary}</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                onLaunchDesk("streams");
                onOpenProviderModal();
              }}
              className="inline-flex items-center gap-2 border border-[var(--border-on-dark)] px-5 py-3 font-mono-tabular text-[12px] font-semibold tracking-[0.06em] text-[var(--ink-on-dark)] uppercase transition-colors hover:bg-white/10"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{t.landing.closingSecondary}</span>
            </button>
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
