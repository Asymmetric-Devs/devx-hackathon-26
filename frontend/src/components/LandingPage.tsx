import {
  Activity,
  ArrowDown,
  ArrowUpRight,
  BarChart3,
  Building2,
  ShieldCheck,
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
    icon: typeof Activity;
  }> = [
    {
      num: t.landing.mod1Num,
      title: t.landing.mod1Title,
      desc: t.landing.mod1Desc,
      cta: t.landing.mod1Cta,
      tab: "streams",
      icon: Activity,
    },
    {
      num: t.landing.mod2Num,
      title: t.landing.mod2Title,
      desc: t.landing.mod2Desc,
      cta: t.landing.mod2Cta,
      tab: "payroll",
      icon: Building2,
    },
    {
      num: t.landing.mod3Num,
      title: t.landing.mod3Title,
      desc: t.landing.mod3Desc,
      cta: t.landing.mod3Cta,
      tab: "analytics",
      icon: BarChart3,
    },
  ];

  const tickerContent = [...t.landing.tickerItems, ...t.landing.tickerItems];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Sticky Editorial Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1260px] items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <a
            href="#/"
            className="flex items-center gap-2.5 text-[var(--ink-primary)] no-underline"
          >
            <BrandMark />
            <span className="font-display text-[17px] font-bold tracking-[-0.03em]">
              CardanoStream
            </span>
            <span className="hidden rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold tracking-[0.06em] text-[var(--ink-muted)] sm:inline-block">
              {t.common.brandTag}
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-[13.5px] font-medium whitespace-nowrap text-[var(--ink-secondary)] lg:flex">
            <a
              href="#architecture"
              className="transition-colors hover:text-[var(--ink-primary)]"
            >
              {t.landing.navArchitecture}
            </a>
            <a
              href="#how-it-works"
              className="transition-colors hover:text-[var(--ink-primary)]"
            >
              {t.landing.navHow}
            </a>
            <a
              href="#modules"
              className="transition-colors hover:text-[var(--ink-primary)]"
            >
              {t.landing.navModules}
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeLangControls />
            <button
              type="button"
              onClick={() => onLaunchDesk("streams")}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-4 py-2 text-[12.5px] font-semibold whitespace-nowrap text-[var(--bg-surface)] transition-opacity hover:opacity-90"
            >
              <span>{t.common.launchDesk}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Split Editorial Hero with Architectural Grid + Live Chronometer */}
      <section className="bg-arch-grid relative overflow-hidden border-b border-[var(--border-hairline)]">
        {/* Faint Oversized Architectural Watermark */}
        <div
          aria-hidden="true"
          className="font-display pointer-events-none absolute -bottom-10 left-4 hidden text-[180px] leading-none font-extrabold tracking-[-0.05em] text-[var(--ink-primary)] opacity-[0.035] select-none lg:block"
        >
          STREAM
        </div>

        <div className="relative mx-auto grid max-w-[1260px] grid-cols-1 items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-12 lg:py-20">
          <div className="lg:col-span-7">
            <div className="kicker">{t.landing.heroKicker}</div>

            <h1 className="font-display mt-5 text-[42px] leading-[1.03] font-extrabold tracking-[-0.035em] text-[var(--ink-primary)] sm:text-[58px] lg:text-[64px]">
              {t.landing.heroLine1}{" "}
              <span className="font-editorial font-normal italic text-[var(--accent-cobalt)]">
                {t.landing.heroItalic}
              </span>{" "}
              <span className="hl-mark mt-1">{t.landing.heroHighlight}</span>
            </h1>

            <p className="mt-6 max-w-xl text-[16px] leading-[1.6] text-[var(--ink-secondary)] sm:text-[17.5px]">
              {t.landing.heroSub}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onLaunchDesk("streams")}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--ink-primary)] px-6 py-3 text-[14px] font-semibold text-[var(--bg-surface)] transition-transform hover:-translate-y-0.5"
              >
                <span>{t.landing.heroPrimaryCta}</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>

              <a
                href="#how-it-works"
                className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-3 text-[14px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
              >
                <span>{t.landing.heroSecondaryCta}</span>
                <ArrowDown className="h-4 w-4" />
              </a>
            </div>

            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--border-hairline)] pt-5 font-mono-tabular text-[11.5px] text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                {t.landing.heroProof1}
              </span>
              <span>· {t.landing.heroProof2}</span>
              <span>· {t.landing.heroProof3}</span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <HeroChronometer onLaunchDesk={() => onLaunchDesk("streams")} />
          </div>
        </div>
      </section>

      {/* Full-Bleed On-Chain Telemetry Marquee */}
      <div className="overflow-hidden border-b border-[var(--border-on-dark)] bg-[var(--bg-contrast)] py-2.5 text-[var(--ink-on-dark)]">
        <div className="ticker-track font-mono-tabular text-[11px] font-medium tracking-[0.09em]">
          {tickerContent.map((item, i) => (
            <span
              key={`${item}-${i}`}
              className="inline-flex items-center gap-4 pr-8 whitespace-nowrap"
            >
              <span>{item}</span>
              <span className="text-[#d7f562]" aria-hidden="true">
                ◆
              </span>
            </span>
          ))}
        </div>
      </div>

      {/* Dark Contrast Band — 01 / Problem & Hard Protocol Proof Metrics */}
      <section
        id="architecture"
        className="border-b border-[var(--border-on-dark)] bg-[var(--bg-contrast)] text-[var(--ink-on-dark)]"
      >
        <div className="mx-auto max-w-[1260px] px-5 py-16 sm:px-8 lg:py-22">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <div className="kicker !text-[var(--ink-on-dark-muted)]">
                {t.landing.gapKicker}
              </div>
              <h2 className="font-display mt-4 text-[32px] leading-[1.08] font-bold tracking-[-0.03em] sm:text-[44px]">
                {t.landing.gapTitleBefore}{" "}
                <span className="font-editorial font-normal italic text-[#d7f562]">
                  {t.landing.gapTitleItalic}
                </span>
              </h2>
            </div>
            <p className="text-[15.5px] leading-[1.65] text-[var(--ink-on-dark-muted)] lg:col-span-5">
              {t.landing.gapBody}
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 divide-y divide-[var(--border-on-dark)] border-y border-[var(--border-on-dark)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {[
              { val: t.landing.metric1Val, label: t.landing.metric1Label },
              { val: t.landing.metric2Val, label: t.landing.metric2Label },
              { val: t.landing.metric3Val, label: t.landing.metric3Label },
              { val: t.landing.metric4Val, label: t.landing.metric4Label },
            ].map((m) => (
              <div key={m.val} className="py-6 sm:px-6 sm:first:pl-0">
                <div className="font-mono-tabular text-[34px] font-semibold tracking-[-0.03em] text-[#34e5a4]">
                  {m.val}
                </div>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--ink-on-dark-muted)]">
                  {m.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Numbered 01..04 Scrollytelling — Protocol Mechanics */}
      <section
        id="how-it-works"
        className="bg-arch-grid border-b border-[var(--border-hairline)]"
      >
        <div className="mx-auto max-w-[1260px] px-5 py-16 sm:px-8 lg:py-22">
          <div className="max-w-2xl">
            <div className="kicker">{t.landing.howKicker}</div>
            <h2 className="font-display mt-3.5 text-[30px] leading-[1.1] font-bold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[40px]">
              {t.landing.howTitle}
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {t.landing.steps.map((step) => (
              <article
                key={step.num}
                className="flex flex-col justify-between rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                    <span className="font-mono-tabular text-[26px] font-semibold tracking-[-0.03em] text-[var(--accent-cobalt)]">
                      {step.num}
                    </span>
                    <span className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-medium text-[var(--ink-secondary)]">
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
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 03 / Workspace Modules Deep-Link Showcase */}
      <section
        id="modules"
        className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]"
      >
        <div className="mx-auto max-w-[1260px] px-5 py-16 sm:px-8 lg:py-22">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <div className="kicker">{t.landing.modulesKicker}</div>
              <h2 className="font-display mt-3.5 text-[30px] leading-[1.1] font-bold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[40px]">
                {t.landing.modulesTitle}
              </h2>
            </div>
            <p className="max-w-md text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
              {t.landing.modulesSub}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-3">
            {modules.map((m) => {
              const Icon = m.icon;
              return (
                <div
                  key={m.tab}
                  className="group flex flex-col justify-between rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 transition-all hover:border-[var(--ink-primary)]"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.08em] text-[var(--ink-muted)]">
                        {m.num}
                      </span>
                      <span className="flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--accent-cobalt)]">
                        <Icon className="h-4.5 w-4.5" />
                      </span>
                    </div>
                    <h3 className="font-display mt-5 text-[22px] font-bold tracking-[-0.025em] text-[var(--ink-primary)]">
                      {m.title}
                    </h3>
                    <p className="mt-2.5 text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                      {m.desc}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onLaunchDesk(m.tab)}
                    className="mt-6 inline-flex w-fit items-center gap-1.5 font-mono-tabular text-[12px] font-semibold text-[var(--ink-primary)] underline-offset-4 group-hover:text-[var(--accent-cobalt)] group-hover:underline"
                  >
                    <span>{m.cta}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Launch CTA Band */}
      <section className="bg-[var(--bg-contrast)] text-[var(--ink-on-dark)]">
        <div className="mx-auto flex max-w-[1260px] flex-col items-start justify-between gap-8 px-5 py-16 sm:px-8 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="kicker !text-[var(--ink-on-dark-muted)]">
              {t.landing.closingKicker}
            </div>
            <h2 className="font-display mt-3 text-[32px] leading-[1.08] font-extrabold tracking-[-0.03em] sm:text-[44px]">
              {t.landing.closingTitle}
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--ink-on-dark-muted)]">
              {t.landing.closingSub}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onLaunchDesk("streams")}
              className="inline-flex items-center gap-2 rounded-full bg-[#d7f562] px-6 py-3 text-[14px] font-bold text-[#0b101b] transition-colors hover:bg-[#c8ea4b]"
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
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border-on-dark)] px-5 py-3 text-[13.5px] font-semibold text-[var(--ink-on-dark)] transition-colors hover:bg-white/10"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{t.landing.closingSecondary}</span>
            </button>
          </div>
        </div>

        {/* Technical Footer */}
        <footer className="border-t border-[var(--border-on-dark)]">
          <div className="mx-auto flex max-w-[1260px] flex-col justify-between gap-4 px-5 py-6 font-mono-tabular text-[11px] text-[var(--ink-on-dark-muted)] sm:px-8 md:flex-row md:items-center">
            <div className="space-y-1">
              <div>{t.landing.footerStack}</div>
              <div>
                stream_vault: {formatShortHash(streamVaultHash, 12, 8)} ·
                payroll_guard: {formatShortHash(payrollGuardHash, 12, 8)}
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
