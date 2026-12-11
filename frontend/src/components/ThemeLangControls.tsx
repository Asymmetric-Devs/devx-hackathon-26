import { Moon, Sun } from "lucide-react";

import { useI18n } from "../i18n";
import { useTheme } from "../theme";

/** Swiss horology circular dial emblem with vermilion chronograph second hand. */
export function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--ink-primary)] bg-[var(--bg-surface)] text-[var(--ink-primary)] ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5">
        {/* 12, 3, 6, 9 dial indices */}
        <line x1="14" y1="2.5" x2="14" y2="5.5" stroke="currentColor" strokeWidth="1.8" />
        <line x1="25.5" y1="14" x2="22.5" y2="14" stroke="currentColor" strokeWidth="1.5" />
        <line x1="14" y1="25.5" x2="14" y2="22.5" stroke="currentColor" strokeWidth="1.5" />
        <line x1="2.5" y1="14" x2="5.5" y2="14" stroke="currentColor" strokeWidth="1.5" />
        {/* Hour & minute hands */}
        <line x1="14" y1="14" x2="14" y2="7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
        <line x1="14" y1="14" x2="19.5" y2="14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
        {/* Sweeping chronograph vermilion second hand + railway lollipop tip */}
        <line x1="11.5" y1="16.5" x2="20.5" y2="7.5" stroke="var(--accent-chrono)" strokeWidth="1.6" />
        <circle cx="20.5" cy="7.5" r="1.7" fill="var(--accent-chrono)" />
        <circle cx="14" cy="14" r="1.5" fill="currentColor" />
      </svg>
    </span>
  );
}

export function ThemeLangControls({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="inline-flex items-center gap-1.5">
      <div
        role="group"
        aria-label="Language"
        className="inline-flex border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-mono-tabular text-[11px] font-semibold"
      >
        <button
          type="button"
          onClick={() => setLocale("en")}
          aria-pressed={locale === "en"}
          className={`px-2 py-1 transition-colors ${
            locale === "en"
              ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
              : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          }`}
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => setLocale("es")}
          aria-pressed={locale === "es"}
          className={`border-l border-[var(--border-hairline)] px-2 py-1 transition-colors ${
            locale === "es"
              ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
              : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          }`}
        >
          ES
        </button>
      </div>

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={
          theme === "dark" ? t.common.switchToLight : t.common.switchToDark
        }
        title={
          theme === "dark" ? t.common.switchToLight : t.common.switchToDark
        }
        className={`inline-flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)] ${
          compact ? "h-7 w-7" : "h-[28px] w-[28px]"
        }`}
      >
        {theme === "dark" ? (
          <Sun className="h-3.5 w-3.5" />
        ) : (
          <Moon className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}
