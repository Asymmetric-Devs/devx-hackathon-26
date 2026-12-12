import { useRef } from "react";
import type { DemoStats } from "../motion/logic";
import { fmtNum, useI18n } from "../i18n";
import { gsap, ScrollTrigger } from "../motion/gsap";
import { useGsap } from "../motion/hooks";
import "./welcome.css";

interface Cell { key: string; label: string; value: number; digits: number; tone: "ok" | "bad" | "brand" | "ink" }

/** Count-up numbers from the demo vault's real activity. Renders nothing without data. */
export function LiveStats({ stats, balance }: { stats: DemoStats | null; balance: bigint | null }) {
  const { t, locale } = useI18n();
  const root = useRef<HTMLElement>(null);
  const cells: Cell[] = stats === null ? [] : [
    { key: "acc", label: t("statAccepted"), value: stats.accepted, digits: 0, tone: "ok" },
    { key: "blk", label: t("statBlocked"), value: stats.blocked, digits: 0, tone: "bad" },
    { key: "mov", label: t("statMoved"), value: Number(stats.moved) / 1_000_000, digits: 2, tone: "brand" },
    ...(balance === null ? [] : [{ key: "bal", label: t("statBalance"), value: Number(balance) / 1_000_000, digits: 2, tone: "ink" as const }]),
  ];
  const sig = cells.map((c) => c.value).join("|");

  useGsap(root, ({ reduce }) => {
    if (cells.length === 0) return;
    const els = gsap.utils.toArray<HTMLElement>(".st-num", root.current!);
    const paint = (el: HTMLElement, c: Cell, v: number) => { el.textContent = fmtNum(v, locale, c.digits); };
    els.forEach((el, i) => paint(el, cells[i]!, reduce ? cells[i]!.value : 0));
    if (reduce) return;
    const items = gsap.utils.toArray<HTMLElement>(".st-cell", root.current!);
    gsap.set(items, { opacity: 0, y: 20 });
    ScrollTrigger.create({
      trigger: root.current, start: "top 80%", once: true,
      onEnter: () => {
        gsap.to(items, { opacity: 1, y: 0, duration: 0.7, stagger: 0.09, ease: "power3.out" });
        els.forEach((el, i) => {
          const c = cells[i]!, o = { v: 0 };
          gsap.to(o, { v: c.value, duration: 1.6, delay: 0.1 + i * 0.09, ease: "power3.out", onUpdate: () => paint(el, c, o.v) });
        });
      },
    });
  }, [sig, locale]);

  if (cells.length === 0) return null;
  return (
    <section className="section st" ref={root} aria-labelledby="st-title">
      <div className="container">
        <h2 id="st-title" className="mark mark-ok">{t("statsTitle")}</h2>
        <p className="section-sub">{t("statsSub", { n: stats?.sample ?? 0 })}</p>
        <dl className="st-grid">
          {cells.map((c) => (
            <div key={c.key} className={`st-cell st-${c.tone}`}>
              <dt><span className="st-sq" />{c.label}</dt>
              <dd><span className="st-num">{fmtNum(c.value, locale, c.digits)}</span></dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
