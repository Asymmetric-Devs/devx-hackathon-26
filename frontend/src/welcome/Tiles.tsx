import { useRef, type ReactNode } from "react";
import { routeHref } from "../route";
import { useI18n } from "../i18n";
import { gsap, ScrollTrigger } from "../motion/gsap";
import { useGsap } from "../motion/hooks";
import { typedSlice } from "../motion/logic";
import { Arrow } from "./Arrow";
import "./welcome.css";

const REPO_URL = "https://github.com/Asymmetric-Devs/devx-hackathon-26";
export const DEV_SNIPPET = `import { buildAgentPay }
  from "@agentvault/off-chain";

const { built } = await buildAgentPay(
  input,       // provider + agent wallet
  deployment,
  recipient,   // on the allow list
  2_000_000n,  // within the budget
);
await built.sign();
await built.submit();`;

/** Lift and a few degrees of tilt toward the pointer. Fine pointers only, never with reduced motion. */
function useTilt(ref: React.RefObject<HTMLElement | null>) {
  useGsap(ref, ({ reduce }) => {
    const el = ref.current;
    if (!el || reduce || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    gsap.set(el, { transformPerspective: 900 });
    const rx = gsap.quickTo(el, "rotationX", { duration: 0.5, ease: "power3.out" });
    const ry = gsap.quickTo(el, "rotationY", { duration: 0.5, ease: "power3.out" });
    const y = gsap.quickTo(el, "y", { duration: 0.5, ease: "power3.out" });
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ry(((e.clientX - r.left) / r.width - 0.5) * 7);
      rx(-((e.clientY - r.top) / r.height - 0.5) * 7);
      y(-6);
    };
    const leave = () => { rx(0); ry(0); y(0); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  });
}

function Tile({ cls, href, external, children }: { cls: string; href?: string; external?: boolean; children: (ref: React.RefObject<HTMLElement | null>) => ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useTilt(ref);
  const kids = children(ref);
  return href
    ? <a ref={ref as React.RefObject<HTMLAnchorElement>} className={`tile ${cls}`} href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>{kids}</a>
    : <div ref={ref as React.RefObject<HTMLDivElement>} className={`tile ${cls}`}>{kids}</div>;
}

/** A tiny looping chat: a valid payment goes through, a bad one is refused. */
function MiniChat({ tile }: { tile: React.RefObject<HTMLElement | null> }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  useGsap(box, ({ reduce }) => {
    const q = gsap.utils.selector(box);
    const rows = q(".tc-row");
    if (reduce) return;
    gsap.set(rows, { opacity: 0, y: 12 });
    const tl = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 0.6 });
    const typing = q(".tc-typing")[0]!;
    gsap.set(typing, { opacity: 0 });
    const dots = gsap.to(q(".tc-typing i"), { y: -3, duration: 0.3, stagger: 0.12, repeat: -1, yoyo: true, ease: "sine.inOut", paused: true });
    const show = (i: number, at: number) => tl.to(rows[i]!, { opacity: 1, y: 0, duration: 0.45, ease: "power3.out" }, at);
    const think = (at: number) => {
      tl.set(typing, { opacity: 1 }, at).call(() => { dots.play(); }, [], at).set(typing, { opacity: 0 }, at + 0.8).call(() => { dots.pause(); }, [], at + 0.8);
    };
    show(0, 0.4); think(1.1); show(1, 1.9);
    show(2, 3.6); think(4.3); show(3, 5.1);
    tl.to(rows, { opacity: 0, y: -8, duration: 0.5, stagger: 0.05, ease: "power2.in" }, 8.4);
    ScrollTrigger.create({ trigger: tile.current, start: "top 95%", end: "bottom 5%", onToggle: (s) => (s.isActive ? tl.play() : tl.pause()) });
  }, [t]);
  return (
    <div className="tc" ref={box} aria-hidden="true">
      <div className="tc-row tc-user"><span>{t("tcUser1")}</span></div>
      <div className="tc-row tc-agent ok"><span><i className="tc-ic" />{t("tcAgent1")}</span></div>
      <div className="tc-row tc-user"><span>{t("tcUser2")}</span></div>
      <div className="tc-row tc-agent bad"><span><i className="tc-ic" />{t("tcAgent2")}</span></div>
      <div className="tc-typing"><i /><i /><i /></div>
    </div>
  );
}

/** A padlock that clicks shut on hover or focus, and once when it scrolls into view. */
function Lock({ tile }: { tile: React.RefObject<HTMLElement | null> }) {
  const box = useRef<SVGSVGElement>(null);
  useGsap(box, ({ reduce }) => {
    const q = gsap.utils.selector(box);
    const el = tile.current;
    if (!el) return;
    const sh = q(".lk-shackle")[0]!;
    gsap.set(sh, { y: reduce ? 0 : -11, transformOrigin: "50% 100%" });
    gsap.set(q(".lk-pulse"), { opacity: 0, transformOrigin: "50% 50%" });
    if (reduce) return;
    const click = gsap.timeline({ paused: true });
    click.to(sh, { y: 0, duration: 0.22, ease: "power4.in" })
      .to(q(".lk-body"), { scaleY: 0.94, duration: 0.07, transformOrigin: "50% 100%", yoyo: true, repeat: 1, ease: "power1.out" })
      .fromTo(q(".lk-pulse"), { scale: 0.7, opacity: 0.7 }, { scale: 1.7, opacity: 0, duration: 0.55, ease: "power2.out" }, "<")
      .to(q(".lk-hole"), { scale: 1.25, duration: 0.1, yoyo: true, repeat: 1, transformOrigin: "50% 50%" }, "<");
    const over = () => click.play();
    const out = () => click.reverse();
    el.addEventListener("pointerenter", over); el.addEventListener("pointerleave", out);
    el.addEventListener("focus", over); el.addEventListener("blur", out);
    const st = ScrollTrigger.create({ trigger: box.current, start: "top 85%", once: true, onEnter: () => { gsap.delayedCall(0.5, () => click.play()); gsap.delayedCall(2.2, () => { if (!el.matches(":hover, :focus")) click.reverse(); }); } });
    return () => { el.removeEventListener("pointerenter", over); el.removeEventListener("pointerleave", out); el.removeEventListener("focus", over); el.removeEventListener("blur", out); st.kill(); };
  });
  return (
    <svg ref={box} className="lk" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <circle className="lk-pulse" cx="60" cy="74" r="34" />
      <path className="lk-shackle" d="M38 54V42a22 22 0 0 1 44 0v12" />
      <rect className="lk-body" x="24" y="54" width="72" height="54" rx="14" />
      <g className="lk-hole"><circle cx="60" cy="77" r="6" /><path d="M60 80v13" /></g>
    </svg>
  );
}

/** The snippet types itself in the first time it scrolls into view. */
function TypedCode() {
  const { t } = useI18n();
  const box = useRef<HTMLPreElement>(null);
  useGsap(box, ({ reduce }) => {
    const shown = box.current!.querySelector<HTMLElement>(".tc-shown")!, rest = box.current!.querySelector<HTMLElement>(".tc-rest")!;
    const paint = (n: number) => { const [a, b] = typedSlice(DEV_SNIPPET, n); shown.textContent = a; rest.textContent = b; };
    if (reduce) { paint(DEV_SNIPPET.length); return; }
    paint(0);
    const o = { n: 0 };
    ScrollTrigger.create({
      trigger: box.current, start: "top 85%", once: true,
      onEnter: () => {
        box.current!.classList.add("typing");
        gsap.to(o, { n: DEV_SNIPPET.length, duration: 2.6, ease: "none", delay: 0.3, onUpdate: () => paint(o.n), onComplete: () => box.current!.classList.remove("typing") });
      },
    });
  }, [t]);
  return <pre className="tile-code" tabIndex={0} ref={box}><code><span className="tc-shown">{DEV_SNIPPET}</span><span className="tc-caret" aria-hidden="true" /><span className="tc-rest" /></code></pre>;
}

export function Tiles() {
  const { t } = useI18n();
  return (
    <section className="section tiles-sec">
      <div className="container">
        <div className="tiles">
          <Tile cls="tile-agent" href={routeHref.agent}>
            {(ref) => (<>
              <span className="tile-kicker">{t("tileAgentKicker")}</span>
              <h2>{t("tileAgentTitle")}</h2>
              <p>{t("tileAgentText")}</p>
              <MiniChat tile={ref} />
              <span className="tile-go">{t("ctaTry")}<Arrow /></span>
            </>)}
          </Tile>
          <Tile cls="tile-vault" href={routeHref.console}>
            {(ref) => (<>
              <span className="tile-kicker">{t("tileVaultKicker")}</span>
              <h2>{t("tileVaultTitle")}</h2>
              <p>{t("tileVaultText")}</p>
              <Lock tile={ref} />
              <span className="tile-go">{t("ctaCreate")}<Arrow /></span>
            </>)}
          </Tile>
          <Tile cls="tile-dev">
            {() => (<>
              <span className="tile-kicker">{t("tileDevKicker")}</span>
              <h2>{t("tileDevTitle")}</h2>
              <p>{t("tileDevText")}</p>
              <TypedCode />
              <a className="tile-go" href={REPO_URL} target="_blank" rel="noreferrer">{t("seeRepo")}<Arrow /></a>
            </>)}
          </Tile>
        </div>
      </div>
    </section>
  );
}
