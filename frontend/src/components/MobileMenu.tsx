import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../i18n";
import { menuNext, trapIndex, type MenuEvent } from "../menu";

export const MENU_QUERY = "(min-width: 1081px)";

/**
 * Menu button plus a dropdown sheet. The sheet traps focus, closes on Escape, on a tap outside, when
 * the route changes and when the window grows to the desktop layout, and returns focus to the button.
 */
export function MobileMenu({ route, children }: { route: string; children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const send = useCallback((ev: MenuEvent) => setOpen((o) => menuNext(o, ev)), []);

  useEffect(() => send("route"), [route, send]);

  useEffect(() => {
    const mq = window.matchMedia(MENU_QUERY);
    const on = () => { if (mq.matches) send("wide"); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [send]);

  useEffect(() => {
    if (!open) return;
    const focusables = () => Array.from(sheet.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)") ?? []);
    focusables()[0]?.focus();
    document.body.classList.add("menu-lock");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { send("escape"); btn.current?.focus(); return; }
      if (e.key !== "Tab") return;
      const items = [btn.current as HTMLElement, ...focusables()];
      const next = trapIndex(items.indexOf(document.activeElement as HTMLElement), items.length, e.shiftKey);
      if (next !== null) { e.preventDefault(); items[next]!.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.classList.remove("menu-lock"); };
  }, [open, send]);

  return (
    <>
      <button ref={btn} type="button" className="menu-btn" aria-expanded={open} aria-controls="mobile-sheet"
        aria-label={open ? t("menuClose") : t("menuOpen")} onClick={() => send("toggle")}>
        <span className="menu-bars" aria-hidden="true"><i /><i /><i /></span>
      </button>
      {open && (
        <>
          <div className="menu-scrim" onClick={() => send("outside")} aria-hidden="true" />
          <div id="mobile-sheet" ref={sheet} className="menu-sheet" role="dialog" aria-label={t("menuTitle")}
            onClick={(e) => { if ((e.target as HTMLElement).closest("a")) send("route"); }}>
            {children}
          </div>
        </>
      )}
    </>
  );
}
