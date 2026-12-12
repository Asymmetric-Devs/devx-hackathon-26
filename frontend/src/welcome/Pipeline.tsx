import { useRef } from "react";
import { demoDeployment } from "../demo";
import { addrCount, fmtAda, periodText, useI18n } from "../i18n";
import { gsap, ScrollTrigger } from "../motion/gsap";
import { useGsap, useMediaQuery } from "../motion/hooks";
import { Arrow } from "./Arrow";
import "./welcome.css";

const SPEC_URL = "https://github.com/Asymmetric-Devs/devx-hackathon-26/blob/main/spec/agentvault.md";
const GX = [100, 300, 500, 700];
const Y = 110, LANE = 232;

/** One payment walked through the four rule checks while the page scrolls. */
export function Pipeline() {
  const { t, locale } = useI18n();
  const wide = useMediaQuery("(min-width: 861px)");
  const roomy = useMediaQuery("(min-height: 720px)");
  const root = useRef<HTMLDivElement>(null);
  const p = demoDeployment.policy;
  const steps = [
    { name: t("chkBudget"), q: t("pipeQ1"), rule: t("chkBudgetRule", { a: fmtAda(p.budgetLovelace, locale), p: periodText(t, p.intervalMs) }) },
    { name: t("chkRecip"), q: t("pipeQ2"), rule: addrCount(t, p.allowedRecipients.length) },
    { name: t("chkFee"), q: t("pipeQ3"), rule: t("chkFeeRule", { a: fmtAda(p.maxNetworkFee, locale) }) },
    { name: t("chkProto"), q: t("pipeQ4"), rule: t("chkProtoRule", { n: p.feeBps / 100 }) },
  ];

  useGsap(root, ({ reduce }) => {
    const q = gsap.utils.selector(root);
    const li = q(".pipe-step");
    const endOk = q(".pe-ok"), endBad = q(".pe-bad");

    if (!wide) {
      if (reduce) return;
      gsap.set(li, { opacity: 0.35 });
      gsap.set([...endOk, ...endBad], { opacity: 0.35 });
      [...li, ...endOk, ...endBad].forEach((el) => {
        ScrollTrigger.create({
          trigger: el, start: "top 78%",
          onEnter: () => gsap.to(el, { opacity: 1, duration: 0.5, ease: "power2.out" }),
          onLeaveBack: () => gsap.to(el, { opacity: 0.35, duration: 0.3 }),
        });
      });
      return;
    }

    const lamp = (i: number, kind: "ok" | "bad") => q(`.pp-lit-${kind}[data-i="${i}"]`);
    const tkA = q(".pp-tk-a")[0]!, tkB = q(".pp-tk-b")[0]!;
    const badOf = (el: Element) => gsap.utils.toArray<Element>(".pp-tk-bad", el);
    gsap.set([tkA, tkB], { opacity: 0, transformOrigin: "50% 50%" });
    gsap.set(q(".pp-check, .pp-cross"), { scale: 0, transformOrigin: "50% 50%" });
    gsap.set(q(".pp-leaf"), { scaleY: 0, transformOrigin: "50% 50%" });
    gsap.set(li, { opacity: 0.35 });
    gsap.set([...endOk, ...endBad], { opacity: 0.35 });

    const tl = gsap.timeline({ defaults: { ease: "power2.inOut" } });
    const light = (i: number, at: number) => {
      tl.to(lamp(i, "ok"), { opacity: 1, duration: 0.25, ease: "power1.out" }, at);
      tl.to(li[i]!, { opacity: 1, duration: 0.3 }, at);
    };
    // A: the valid payment passes all four checks and lands.
    tl.set(tkA, { x: 40, y: Y, scale: 0.5 }, 0);
    tl.to(tkA, { opacity: 1, scale: 1, duration: 0.6, ease: "back.out(2)" }, 0);
    GX.forEach((x, i) => {
      const at = 0.9 + i * 1.5;
      tl.to(tkA, { x, duration: 1.3 }, at - 0.3);
      light(i, at + 0.7 - 0.3);
    });
    const fork = 6.6;
    tl.to(tkA, { x: 810, duration: 0.9 }, fork - 0.1);
    tl.to(tkA, { x: 845, duration: 0.6, ease: "sine.in" }, fork + 0.8);
    tl.to(tkA, { y: 60, duration: 0.6, ease: "sine.out" }, fork + 0.8);
    tl.to(tkA, { scale: 0.4, opacity: 0, duration: 0.25, ease: "power2.in" }, fork + 1.35);
    tl.to(q(".pp-nodeok"), { opacity: 1, duration: 0.3 }, fork + 1.35);
    tl.to(q(".pp-check"), { scale: 1, duration: 0.5, ease: "back.out(2.6)" }, fork + 1.45);
    tl.to(endOk, { opacity: 1, duration: 0.4 }, fork + 1.45);
    // Lights out, then B: the second payment is stopped at the allow list.
    const out = 9.3;
    tl.to(q(".pp-lit-ok"), { opacity: 0, duration: 0.4 }, out);
    tl.to(li, { opacity: 0.35, duration: 0.4 }, out);
    const b0 = out + 0.5;
    tl.set(tkB, { x: 40, y: Y, scale: 0.5 }, b0);
    tl.to(tkB, { opacity: 1, scale: 1, duration: 0.6, ease: "back.out(2)" }, b0);
    tl.to(tkB, { x: GX[0]!, duration: 1.3 }, b0 + 0.3);
    light(0, b0 + 1.35);
    tl.to(tkB, { x: GX[1]!, duration: 1.3 }, b0 + 1.7);
    const hit = b0 + 3.0;
    tl.to(q(".pp-leaf"), { scaleY: 1, duration: 0.18, ease: "power4.out" }, hit);
    tl.to([lamp(1, "bad"), ...badOf(tkB)], { opacity: 1, duration: 0.15 }, hit);
    tl.to(li[1]!, { opacity: 1, duration: 0.2 }, hit);
    tl.to(tkB, { x: GX[1]! - 14, duration: 0.14, ease: "power3.out" }, hit);
    tl.to(tkB, { x: GX[1]!, duration: 0.3, ease: "power2.inOut" }, hit + 0.14);
    tl.to(tkB, { y: LANE, duration: 0.7, ease: "power2.in" }, hit + 0.6);
    tl.to(tkB, { x: 826, duration: 1.5, ease: "power1.inOut" }, hit + 1.25);
    tl.to(tkB, { scale: 0.4, opacity: 0, duration: 0.25, ease: "power2.in" }, hit + 2.7);
    tl.to(q(".pp-nodebad"), { opacity: 1, duration: 0.3 }, hit + 2.7);
    tl.to(q(".pp-cross"), { scale: 1, duration: 0.5, ease: "back.out(2.6)" }, hit + 2.8);
    tl.to(endBad, { opacity: 1, duration: 0.4 }, hit + 2.8);
    tl.to({}, { duration: 0.8 });

    if (reduce) { tl.progress(1).pause(); gsap.set(li, { opacity: 1 }); return; }
    tl.pause();
    if (roomy) {
      ScrollTrigger.create({
        animation: tl, trigger: ".pipe-pin", scroller: undefined, start: "top 72px", end: "+=2400",
        pin: true, scrub: 0.7, anticipatePin: 1,
      });
    } else {
      ScrollTrigger.create({ animation: tl, trigger: ".pipe-pin", start: "top 70%", end: "bottom 30%", scrub: 0.7 });
    }
  }, [wide, roomy, t]);

  return (
    <section className="section pipe" ref={root}>
      <div className="pipe-pin">
        <div className="container">
          <div className="section-row">
            <div>
              <h2 className="mark mark-accent">{t("howTitle")}</h2>
              <p className="section-sub">{t("howSub")}</p>
            </div>
            <a className="see-more" href={SPEC_URL} target="_blank" rel="noreferrer">{t("seeSpec")}<Arrow /></a>
          </div>

          <div className="pipe-scene" aria-hidden="true">
            <svg className="pp-svg" viewBox="0 0 1000 290" focusable="false">
              <path className="pp-rail" d={`M0 ${Y}H810`} />
              <path className="pp-rail" d={`M800 ${Y}C830 ${Y} 820 60 850 60`} />
              <path className="pp-rail bad" d={`M${GX[1]} ${Y + 20}V${LANE - 14}Q${GX[1]} ${LANE} ${GX[1] + 14} ${LANE}H850`} />
              {GX.map((x, i) => (
                <g key={x}>
                  <rect className="pp-post" x={x - 5} y="58" width="10" height="38" rx="3" />
                  <rect className="pp-post" x={x - 5} y={Y + 14} width="10" height="38" rx="3" />
                  {i === 1 && (<>
                    <rect className="pp-leaf" x={x - 5} y="96" width="10" height="14" />
                    <rect className="pp-leaf" x={x - 5} y={Y} width="10" height="14" />
                  </>)}
                  <circle className="pp-lamp" cx={x} cy="32" r="12" />
                  <text className="pp-num" x={x} y="36.5">{i + 1}</text>
                  <g className="pp-lit-ok" data-i={i}><circle cx={x} cy="32" r="12" /><text x={x} y="36.5">{i + 1}</text></g>
                  <g className="pp-lit-bad" data-i={i}><circle cx={x} cy="32" r="12" /><text x={x} y="36.5">{i + 1}</text></g>
                </g>
              ))}
              <g>
                <rect className="pp-node" x="850" y="34" width="140" height="52" rx="14" />
                <rect className="pp-nodeok" x="850" y="34" width="140" height="52" rx="14" />
                <text className="pp-t-label" x="868" y="66">{t("flowOk")}</text>
                <g className="pp-check" transform="translate(962 60)"><circle r="11" className="pp-check-bg" /><path d="M-5 .5l3.6 3.6L5.4-3.6" /></g>
              </g>
              <g>
                <rect className="pp-node" x="850" y={LANE - 26} width="140" height="52" rx="14" />
                <rect className="pp-nodebad" x="850" y={LANE - 26} width="140" height="52" rx="14" />
                <text className="pp-t-label" x="868" y={LANE + 5}>{t("flowBad")}</text>
                <g className="pp-cross" transform={`translate(962 ${LANE})`}><circle r="11" className="pp-cross-bg" /><path d="M-4-4l8 8M4-4l-8 8" /></g>
              </g>
              {[["a", t("pipePayOk")], ["b", t("pipePayBad")]].map(([k, label]) => (
                <g key={k} className={`pp-tk pp-tk-${k}`}>
                  <rect className="pp-tk-base" x="-34" y="-14" width="68" height="28" rx="14" />
                  <rect className="pp-tk-bad" x="-34" y="-14" width="68" height="28" rx="14" />
                  <text y="4.5">{k === "a" ? "2 ADA" : "5 ADA"}</text>
                  <title>{label}</title>
                </g>
              ))}
            </svg>
            <div className="pipe-tags">
              <span className="pipe-tag"><span className="mini ok" />{t("pipePayOk")}</span>
              <span className="pipe-tag"><span className="mini bad" />{t("pipePayBad")}</span>
              <span className="pipe-hint">{t("pipeHint")}</span>
            </div>
          </div>

          <div className="pipe-grid">
            <ol className="pipe-steps">
              {steps.map((s, i) => (
                <li key={i} className="pipe-step">
                  <span className="ps-n mono">{t("pipeStep", { n: i + 1 })}</span>
                  <strong>{s.name}</strong>
                  <span className="ps-q">{s.q}</span>
                  <span className="ps-rule mono">{s.rule}</span>
                </li>
              ))}
            </ol>
            <div className="pipe-ends">
              <div className="pe-ok"><strong>{t("flowOk")}</strong><span>{t("flowOkS")}</span></div>
              <div className="pe-bad"><strong>{t("flowBad")}</strong><span>{t("pipeNoMove")}</span></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
