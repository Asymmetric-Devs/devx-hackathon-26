import { Moon, Sun } from "lucide-react";

import { useI18n } from "../i18n";
import { useTheme } from "../theme";

export function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-sm bg-[var(--ink-primary)] text-[var(--bg-surface)] ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-4.5 w-4.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="square"
      >
        <path d="M3 8h9c2 0 3.5-2 5.5-2H21" />
        <path d="M3 12h18" stroke="var(--accent-signal)" />
        <path d="M3 16h6.5c2 0 3.5 2 5.5 2H21" />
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
        className="inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 font-mono-tabular text-[11px] font-semibold"
      >
        <button
          type="button"
          onClick={() => setLocale("en")}
          aria-pressed={locale === "en"}
          className={`rounded-full px-2 py-0.5 transition-colors ${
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
          className={`rounded-full px-2 py-0.5 transition-colors ${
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
        className={`inline-flex items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] ${
          compact ? "h-7 w-7" : "h-8 w-8"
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
