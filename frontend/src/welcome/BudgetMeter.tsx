import { useMemo, useRef } from "react";
import { useI18n } from "../i18n";
import { gsap, ScrollTrigger } from "../motion/gsap";
import { useGsap } from "../motion/hooks";
import { budgetSteps } from "../motion/logic";
import "./welcome.css";

const LIMIT = 20;
const AMOUNTS = [2, 5, 8, 5, 3] as const;

/** An illustration of the period budget: payments fill it, the one that would cross the limit hits a wall. */
export function BudgetMeter() {
  const { t } = useI18n();
  const root = useRef<HTMLElement>(null);
  const steps = useMemo(() => budgetSteps(LIMIT, AMOUNTS), []);

  useGsap(root, ({ reduce }) => {
    const q = gsap.utils.selector(root);
    const segs = q(".bm-fill"), labs = q(".bm-lab");
    const total = q(".bm-total")[0]!, ghost = q(".bm-ghost")[0]!, pill = q(".bm-pill")[0]!, wall = q(".bm-wall")[0]!;
    const counter = { v: 0 };
    const paint = () => { total.textContent = String(Math.round(counter.v)); };
    const last = steps.filter((s) => s.status === "accepted").pop()!.total;

    if (reduce) {
      gsap.set(segs, { scaleX: 1 }); gsap.set(labs, { opacity: 1 });
      counter.v = last; paint();
      gsap.set(pill, { opacity: 1 }); gsap.set(wall, { opacity: 1 });
      return;
    }

    const resetState = () => {
      gsap.set(segs, { scaleX: 0 }); gsap.set(labs, { opacity: 0 });
      gsap.set(ghost, { opacity: 0, x: 40 }); gsap.set(pill, { opacity: 0, y: 8 });
      counter.v = 0; paint();
    };
    resetState();
    const tl = gsap.timeline({ paused: true, repeat: -1, repeatRefresh: false });
    tl.call(resetState, [], 0);
    let at = 0.6, k = 0;
    steps.forEach((s) => {
      if (s.status === "accepted") {
        const i = k++;
        tl.to(segs[i]!, { scaleX: 1, duration: 0.55, ease: "power3.out" }, at);
        tl.to(labs[i]!, { opacity: 1, duration: 0.3 }, at + 0.3);
        tl.to(counter, { v: s.total, duration: 0.55, ease: "power3.out", onUpdate: paint }, at);
        at += 1.05;
      } else {
        at += 0.3;
        tl.to(ghost, { opacity: 1, duration: 0.2 }, at);
        tl.to(ghost, { x: 0, duration: 0.55, ease: "power3.in" }, at);
        const hit = at + 0.55;
        tl.to(wall, { scaleY: 1.12, duration: 0.07, yoyo: true, repeat: 3, ease: "none" }, hit);
        tl.to(q(".bm-wall-bad"), { opacity: 1, duration: 0.1 }, hit);
        tl.to(ghost, { x: 38, duration: 0.45, ease: "back.out(2.2)" }, hit);
        tl.to(ghost, { opacity: 0, duration: 0.3 }, hit + 0.55);
        tl.to(pill, { opacity: 1, y: 0, duration: 0.4, ease: "back.out(2)" }, hit);
        tl.to([pill, q(".bm-wall-bad")], { opacity: 0, duration: 0.4 }, hit + 2.1);
        at = hit + 2.3;
      }
    });
    tl.to(segs, { scaleX: 0, duration: 0.6, ease: "power2.inOut", stagger: { each: 0.06, from: "end" } }, at);
    tl.to(labs, { opacity: 0, duration: 0.2 }, at);
    tl.to(counter, { v: 0, duration: 0.6, ease: "power2.inOut", onUpdate: paint }, at);
    tl.to({}, { duration: 0.5 });

    ScrollTrigger.create({
      trigger: root.current, start: "top 75%", end: "bottom 15%",
      onEnter: () => tl.restart(), onEnterBack: () => tl.restart(), onLeave: () => tl.pause(), onLeaveBack: () => tl.pause(),
    });
  }, [t, steps]);

  let run = 0;
  const accepted = steps.filter((s) => s.status === "accepted");
  const blocked = steps.find((s) => s.status === "blocked")!;
  return (
    <section className="section bm" ref={root}>
      <div className="container bm-grid">
        <div className="bm-copy">
          <h2 className="mark mark-accent">{t("budTitle")}</h2>
          <p className="section-sub">{t("budSub")}</p>
          <p className="bm-alt">{t("budAlt")}</p>
        </div>
        <div className="bm-card" role="img" aria-label={t("budMeterAria")}>
          <div className="gs-cap-tag bm-tag">{t("scTag")}</div>
          <div className="bm-head">
            <span className="label">{t("spentPeriod")}</span>
            <span className="bm-num"><b className="bm-total">0</b><span className="bm-of">{t("budOf", { n: LIMIT })}</span></span>
          </div>
          <div className="bm-stage" aria-hidden="true">
            <div className="bm-track">
              {accepted.map((s, i) => {
                const left = (run / LIMIT) * 100; run = s.total;
                return (
                  <div key={i} className="bm-seg" style={{ left: `${left}%`, width: `${(s.amount / LIMIT) * 100}%` }}>
                    <span className={`bm-fill c${i % 2}`} />
                    <span className="bm-lab mono">+{s.amount}</span>
                  </div>
                );
              })}
            </div>
            <span className="bm-wall"><span className="bm-wall-bad" /></span>
            <span className="bm-ghost mono">+{blocked.amount}</span>
            <span className="bm-pill">{t("budBlocked")}</span>
            <div className="bm-axis mono">{[0, 5, 10, 15, 20].map((n) => <span key={n}>{n}</span>)}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
