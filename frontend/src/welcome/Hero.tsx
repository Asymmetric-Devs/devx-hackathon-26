import { Fragment, useRef } from "react";
import { config } from "../config";
import { routeHref } from "../route";
import { useI18n } from "../i18n";
import { gsap } from "../motion/gsap";
import { useGsap } from "../motion/hooks";
import { GateScene } from "./GateScene";
import { Arrow } from "./Arrow";

/** Headline words rise out of a clip, one after another. The text is in the DOM from the first paint. */
export function Hero() {
  const { t } = useI18n();
  const root = useRef<HTMLElement>(null);
  const words = t("heroTitle").split(" ");

  useGsap(root, ({ reduce }) => {
    if (reduce) return;
    const q = gsap.utils.selector(root);
    const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
    tl.from(q(".hw-in"), { yPercent: 105, duration: 1.1, stagger: 0.075 })
      .from(q(".hero-fade"), { opacity: 0, y: 14, duration: 0.8, stagger: 0.1, ease: "power3.out" }, 0.45)
      .from(q(".gs-fig"), { opacity: 0, y: 24, duration: 0.9, ease: "power3.out" }, 0.7);
  }, [t]);

  return (
    <section className="hero welcome-hero" ref={root}>
      <div className="container">
        <div className="hero-copy">
          <h1 aria-label={t("heroTitle")}>
            {words.map((w, i) => (
              <Fragment key={i}><span className="hw" aria-hidden="true"><span className="hw-in">{w}</span></span>{i < words.length - 1 ? " " : ""}</Fragment>
            ))}
          </h1>
          <div className="hero-under">
            <p className="sub hero-fade">{t("heroSub")}</p>
            <div className="hero-actions hero-fade">
              <div className="cta-row">
                <a className="btn cta-main hero-cta-primary" href={routeHref.agent}>{t("ctaTry")}<Arrow /></a>
                <a className="btn cta-main" href={routeHref.console}>{t("ctaCreate")}</a>
              </div>
              <p className="cta-note">{t("noWalletLine")}</p>
            </div>
          </div>
        </div>
        {config.network !== "preprod" && <p className="notice error">{t("networkWarn")}</p>}
        <GateScene />
      </div>
    </section>
  );
}
