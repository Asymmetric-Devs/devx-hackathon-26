import { useRef } from "react";
import { demoDeployment } from "../demo";
import { fmtAda, periodText, useI18n, type Key } from "../i18n";
import { gsap, ScrollTrigger } from "../motion/gsap";
import { useGsap, useMediaQuery } from "../motion/hooks";
import { HERO_SCENARIOS, RULE_LAMP, type RuleId } from "../motion/logic";
import "./welcome.css";

interface Pt { x: number; y: number }
interface Layout {
  vertical: boolean; w: number; h: number;
  agent: Pt; agentBox: { w: number; h: number }; S: Pt; G: Pt; X: Pt;
  c: Pt; R: number; gh: number; tw: number;
  sup: Pt; str: Pt; nodeBox: { w: number; h: number }; supIn: Pt;
  chip: Pt; vaultLabel: Pt; vaultSub: Pt; vaultAnchor: "middle" | "start";
}

const WIDE: Layout = {
  vertical: false, w: 1000, h: 400,
  agent: { x: 96, y: 200 }, agentBox: { w: 112, h: 112 },
  S: { x: 196, y: 200 }, G: { x: 316, y: 200 }, X: { x: 690, y: 200 },
  c: { x: 500, y: 200 }, R: 130, gh: 32, tw: 84,
  sup: { x: 880, y: 110 }, str: { x: 880, y: 290 }, nodeBox: { w: 190, h: 68 }, supIn: { x: 790, y: 110 },
  chip: { x: 292, y: 146 }, vaultLabel: { x: 500, y: 154 }, vaultSub: { x: 500, y: 276 }, vaultAnchor: "middle",
};
const TALL: Layout = {
  vertical: true, w: 360, h: 600,
  agent: { x: 180, y: 58 }, agentBox: { w: 150, h: 76 },
  S: { x: 180, y: 140 }, G: { x: 180, y: 186 }, X: { x: 180, y: 426 },
  c: { x: 180, y: 306 }, R: 98, gh: 44, tw: 72,
  sup: { x: 95, y: 522 }, str: { x: 265, y: 522 }, nodeBox: { w: 150, h: 62 }, supIn: { x: 95, y: 490 },
  chip: { x: 262, y: 186 }, vaultLabel: { x: 214, y: 304 }, vaultSub: { x: 214, y: 326 }, vaultAnchor: "start",
};

const tight = (a: string) => (a.length > 18 ? `${a.slice(0, 10)}…${a.slice(-6)}` : a);

const CHIP: Record<RuleId, Key> = { allow: "scNotAllowed", budget: "scOverBudget", fee: "scFeeHigh" };

/** The hero: an agent tries payments, the vault gate lets the valid ones through and bounces the rest. */
export function GateScene() {
  const { t, locale } = useI18n();
  const vertical = useMediaQuery("(max-width: 860px)");
  const L = vertical ? TALL : WIDE;
  const root = useRef<HTMLDivElement>(null);
  const p = demoDeployment.policy;
  const budget = `${fmtAda(p.budgetLovelace, locale)} ADA / ${periodText(t, p.intervalMs)}`;

  const dx = Math.sqrt(L.R * L.R - L.gh * L.gh);
  const gateIn = { x: L.c.x - dx, y: L.c.y };
  const arcTop = `M${gateIn.x} ${L.c.y - L.gh}A${L.R} ${L.R} 0 0 1 ${L.c.x + dx} ${L.c.y - L.gh}`;
  const arcBot = `M${L.c.x + dx} ${L.c.y + L.gh}A${L.R} ${L.R} 0 0 1 ${gateIn.x} ${L.c.y + L.gh}`;
  const rot = L.vertical ? `rotate(90 ${L.c.x} ${L.c.y})` : undefined;
  const leafW = 10;
  const lampX = [-60, -20, 20, 60].map((o) => L.c.x + o);
  const lampY = L.c.y + 38;
  const stalls = (rule: RuleId) => RULE_LAMP[rule];

  useGsap(root, ({ reduce }) => {
    const q = gsap.utils.selector(root);
    const tks = q(".gs-tk");
    const lampsOk = q(".gs-lamp-ok"), lampsBad = q(".gs-lamp-bad");
    const leaves = q(".gs-leaf"), leafBad = q(".gs-leaf-bad");
    const ringBad = q(".gs-ring-bad");
    const chips = (r: RuleId) => q(`.gs-chip[data-r="${r}"]`);
    const halo = (tg: string) => q(`.gs-halo[data-t="${tg}"]`);
    const okNode = (tg: string) => q(`.gs-nodeok[data-t="${tg}"]`);
    const check = (tg: string) => q(`.gs-check[data-t="${tg}"]`);
    const within = (el: Element, sel: string) => gsap.utils.toArray<Element>(sel, el);
    const P = (tg: string): Pt => (tg === "sup" ? L.supIn : { x: L.str.x - (L.vertical ? 0 : L.nodeBox.w / 2), y: L.vertical ? L.str.y - L.nodeBox.h / 2 : L.str.y });

    gsap.set(leaves, { scaleY: 0.18, transformOrigin: "50% 0%" });
    gsap.set(q(".gs-leaf-b"), { transformOrigin: "50% 100%" });

    if (reduce) {
      // Finished frame: one payment landed, one bounced off the gate.
      gsap.set(okNode("sup"), { opacity: 1 });
      gsap.set(check("sup"), { scale: 1, opacity: 1, transformOrigin: "50% 50%" });
      gsap.set(tks[1]!, { x: L.G.x, y: L.G.y, opacity: 1 });
      gsap.set(within(tks[1]!, ".gs-tk-bad"), { opacity: 1 });
      gsap.set(leaves, { scaleY: 1 });
      gsap.set(leafBad, { opacity: 1 });
      gsap.set(lampsBad[RULE_LAMP.allow]!, { opacity: 1 });
      gsap.set(lampsOk.slice(0, 1), { opacity: 1 });
      gsap.set(chips("allow"), { opacity: 1 });
      return;
    }

    gsap.set(tks, { opacity: 0, transformOrigin: "50% 50%" });
    gsap.set(check("sup"), { scale: 0, transformOrigin: "50% 50%" });
    const master = gsap.timeline({ repeat: -1, paused: true });
    const unit = (a: Pt, b: Pt) => { const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }; };
    const dirBack = unit(L.G, L.S);

    let at = 0.4;
    HERO_SCENARIOS.forEach((sc, i) => {
      const tk = tks[i]!;
      const bad = within(tk, ".gs-tk-bad");
      const t0 = at;
      master.set(tk, { x: L.S.x, y: L.S.y, scale: 0.6, opacity: 0 }, t0);
      master.to(tk, { opacity: 1, scale: 1, duration: 0.4, ease: "back.out(2)" }, t0);

      if (sc.verdict === "pass") {
        master.to(tk, { x: L.G.x, y: L.G.y, duration: 0.75, ease: "power2.inOut" }, t0 + 0.35);
        const through = t0 + 1.1;
        master.to(tk, { x: L.X.x, y: L.X.y, duration: 1.1, ease: "power1.inOut" }, through);
        [0, 1, 2, 3].forEach((k) => {
          master.to(lampsOk[k]!, { opacity: 1, duration: 0.16, ease: "power1.out" }, through + 0.12 + k * 0.23);
        });
        const lastOk = through + 1.1;
        const toNode = { duration: 0.75 };
        master.to(tk, { x: P(sc.target).x, duration: toNode.duration, ease: L.vertical ? "sine.inOut" : "sine.in" }, lastOk);
        master.to(tk, { y: P(sc.target).y, duration: toNode.duration, ease: L.vertical ? "sine.inOut" : "sine.out" }, lastOk);
        const land = lastOk + toNode.duration;
        master.to(tk, { scale: 0.4, opacity: 0, duration: 0.22, ease: "power2.in" }, land - 0.05);
        master.to(okNode(sc.target), { opacity: 1, duration: 0.25 }, land - 0.05);
        master.to(check(sc.target), { scale: 1, duration: 0.45, ease: "back.out(2.6)" }, land);
        const out = land + 0.85;
        master.to([okNode(sc.target), check(sc.target)], { opacity: 0, duration: 0.35 }, out);
        master.set(check(sc.target), { scale: 0, opacity: 1 }, out + 0.4);
        master.to(lampsOk, { opacity: 0, duration: 0.3 }, out);
        at = out + 0.45;
      } else {
        const rule = sc.rule!;
        master.to(halo(sc.target), { opacity: 1, duration: 0.3, yoyo: true, repeat: 1 }, t0 + 0.2);
        const hit = t0 + 0.95;
        master.to(tk, { x: L.G.x, y: L.G.y, duration: 0.6, ease: "power2.in" }, t0 + 0.35);
        // The gate slams shut and the ring flashes red.
        master.to(leaves, { scaleY: 1, duration: 0.14, ease: "power4.out" }, hit);
        master.to([...leafBad, ...bad, lampsBad[stalls(rule)]!], { opacity: 1, duration: 0.1 }, hit);
        master.to(ringBad, { opacity: 0.9, duration: 0.08, yoyo: true, repeat: 1 }, hit);
        // Recoil: a hard kick back, a small rattle, then the slow return.
        master.to(tk, { x: L.G.x + dirBack.x * 30, y: L.G.y + dirBack.y * 30, duration: 0.2, ease: "power3.out" }, hit);
        master.to(tk, { x: L.G.x + dirBack.x * 18, y: L.G.y + dirBack.y * 18, duration: 0.12, ease: "power1.inOut" }, hit + 0.2);
        master.to(chips(rule), { opacity: 1, y: 0, duration: 0.35, ease: "back.out(2)" }, hit + 0.05);
        master.set(chips(rule), { y: 8 }, t0);
        const back = hit + 0.95;
        master.to(tk, { x: L.S.x, y: L.S.y, duration: 0.7, ease: "power2.inOut" }, back);
        master.to(tk, { opacity: 0, scale: 0.7, duration: 0.25 }, back + 0.55);
        master.to(chips(rule), { opacity: 0, duration: 0.3 }, back + 0.1);
        master.to(leaves, { scaleY: 0.18, duration: 0.55, ease: "power3.out" }, back);
        master.to([...leafBad, ...bad, lampsBad[stalls(rule)]!], { opacity: 0, duration: 0.4 }, back);
        at = back + 0.95;
      }
    });
    master.to({}, { duration: 0.5 }, at);

    const dial = gsap.to(q(".gs-dial"), { rotation: 360, svgOrigin: `${L.c.x} ${L.c.y}`, duration: 90, ease: "none", repeat: -1, paused: true });
    ScrollTrigger.create({
      trigger: root.current, start: "top bottom", end: "bottom top",
      onToggle: (s) => { master.paused(!s.isActive); dial.paused(!s.isActive); },
    });
  }, [vertical, t]);

  const chipW = (key: Key) => Math.round(t(key).length * 6.7 + 28);
  const node = ({ id, pt, label, sub, dashed }: { id: "sup" | "str"; pt: Pt; label: string; sub: string; dashed?: boolean }) => {
    const { w, h } = L.nodeBox;
    const x = pt.x - w / 2, y = pt.y - h / 2;
    return (
      <g key={id}>
        <rect className="gs-halo" data-t={id} x={x - 6} y={y - 6} width={w + 12} height={h + 12} rx="22" />
        <rect className={dashed ? "gs-node dashed" : "gs-node"} x={x} y={y} width={w} height={h} rx="16" />
        <rect className="gs-nodeok" data-t={id} x={x} y={y} width={w} height={h} rx="16" />
        <text className="gs-t-label" x={x + 18} y={pt.y - 4}>{label}</text>
        <text className="gs-t-mono" x={x + 18} y={pt.y + 15}>{sub}</text>
        {id === "sup" && (
          <g className="gs-check" data-t="sup" transform={`translate(${x + w - 22} ${y + 22})`}>
            <circle r="11" className="gs-check-bg" />
            <path d="M-5 0.5l3.6 3.6L5.4-3.6" className="gs-check-mark" />
          </g>
        )}
      </g>
    );
  };

  return (
    <figure className="gs-fig" ref={root}>
      <svg className="gs-svg" viewBox={`0 0 ${L.w} ${L.h}`} aria-hidden="true" focusable="false">
        {/* tracks */}
        <path className="gs-track" d={L.vertical ? `M${L.agent.x} ${L.agent.y + L.agentBox.h / 2}V${gateIn.y - 0}` : `M${L.agent.x + L.agentBox.w / 2} ${L.agent.y}H${gateIn.x}`} />
        {L.vertical ? (
          <>
            <path className="gs-track" d={`M${L.c.x} ${L.c.y + L.R}C${L.c.x} ${L.c.y + L.R + 40} ${L.sup.x} ${L.supIn.y - 40} ${L.sup.x} ${L.supIn.y}`} />
            <path className="gs-track dashed" d={`M${L.c.x} ${L.c.y + L.R}C${L.c.x} ${L.c.y + L.R + 40} ${L.str.x} ${L.str.y - L.nodeBox.h / 2 - 40} ${L.str.x} ${L.str.y - L.nodeBox.h / 2}`} />
          </>
        ) : (
          <>
            <path className="gs-track" d={`M${L.c.x + dx} ${L.c.y}C${L.c.x + dx + 90} ${L.c.y} ${L.supIn.x - 90} ${L.supIn.y} ${L.supIn.x} ${L.supIn.y}`} />
            <path className="gs-track dashed" d={`M${L.c.x + dx} ${L.c.y}C${L.c.x + dx + 90} ${L.c.y} ${L.str.x - L.nodeBox.w / 2 - 90} ${L.str.y} ${L.str.x - L.nodeBox.w / 2} ${L.str.y}`} />
          </>
        )}

        {/* agent */}
        <g>
          <rect className="gs-node" x={L.agent.x - L.agentBox.w / 2} y={L.agent.y - L.agentBox.h / 2} width={L.agentBox.w} height={L.agentBox.h} rx="20" />
          <g transform={`translate(${L.agent.x + (L.vertical ? -42 : 0)} ${L.agent.y + (L.vertical ? 0 : -14)})`} className="gs-key">
            <circle cx="-12" cy="0" r="9" />
            <path d="M-3 0H20M13 0v7M19 0v5" />
          </g>
          <text className="gs-t-label" textAnchor={L.vertical ? "start" : "middle"} x={L.agent.x + (L.vertical ? 4 : 0)} y={L.agent.y + (L.vertical ? 6 : 34)}>{t("labelAgent")}</text>
        </g>

        {/* vault */}
        <g transform={rot}>
          <circle className="gs-dial" cx={L.c.x} cy={L.c.y} r={L.R - 24} />
          <path className="gs-ring" d={arcTop} /><path className="gs-ring" d={arcBot} />
          <path className="gs-ring-bad" d={arcTop} /><path className="gs-ring-bad" d={arcBot} />
          {[0, 1].map((b) => (
            <g key={b} className={b ? "gs-leaf gs-leaf-b" : "gs-leaf gs-leaf-t"}>
              <rect className="gs-leaf-ink" x={gateIn.x - leafW / 2} y={b ? L.c.y : L.c.y - L.gh} width={leafW} height={L.gh} rx="3" />
              <rect className="gs-leaf-bad" x={gateIn.x - leafW / 2} y={b ? L.c.y : L.c.y - L.gh} width={leafW} height={L.gh} rx="3" />
            </g>
          ))}
          {lampX.map((x, k) => (
            <g key={k}>
              <circle className="gs-lamp" cx={x} cy={lampY} r="6" />
              <circle className="gs-lamp-ok" cx={x} cy={lampY} r="6" />
              <circle className="gs-lamp-bad" cx={x} cy={lampY} r="6" />
            </g>
          ))}
        </g>
        <text className="gs-t-vault" textAnchor={L.vaultAnchor} x={L.vaultLabel.x} y={L.vaultLabel.y}>{t("scVault")}</text>
        <text className="gs-t-mono" textAnchor={L.vaultAnchor} x={L.vaultSub.x} y={L.vaultSub.y}>{budget}</text>

        {/* recipients */}
        {node({ id: "sup", pt: L.sup, label: t("labelSupplier"), sub: tight(p.allowedRecipients[0] ?? "") })}
        {node({ id: "str", pt: L.str, label: t("scStranger"), sub: "addr_test1q…x9f2", dashed: true })}

        {/* rule chips */}
        {(Object.keys(CHIP) as RuleId[]).map((r) => {
          const w = chipW(CHIP[r]);
          return (
            <g key={r} className="gs-chip" data-r={r}>
              <rect x={L.chip.x - w / 2} y={L.chip.y - 14} width={w} height="28" rx="14" />
              <text x={L.chip.x} y={L.chip.y + 4.5} textAnchor="middle">{t(CHIP[r])}</text>
            </g>
          );
        })}

        {/* payments */}
        {HERO_SCENARIOS.map((sc, i) => (
          <g key={i} className="gs-tk">
            <rect className="gs-tk-base" x={-L.tw / 2} y="-16" width={L.tw} height="32" rx="16" />
            <rect className="gs-tk-bad" x={-L.tw / 2} y="-16" width={L.tw} height="32" rx="16" />
            <text className="gs-t-amt" textAnchor="middle" y="4.5">{sc.amount}</text>
          </g>
        ))}
      </svg>
      <figcaption className="gs-cap">
        <span className="gs-cap-tag">{t("scTag")}</span> {t("scCaption")}
      </figcaption>
    </figure>
  );
}
