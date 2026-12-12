import { useEffect, useLayoutEffect, useState, type DependencyList, type RefObject } from "react";
import { gsap } from "./gsap";

export interface MotionEnv { reduce: boolean }

/**
 * Run GSAP setup scoped to a ref. Everything made inside `build` (tweens, timelines, ScrollTriggers,
 * listeners added through the context) is reverted on cleanup, so React StrictMode's double mount
 * and route changes leave nothing behind. Reduced motion is passed in so the build can show the
 * final static state instead of playing.
 */
export function useGsap(scope: RefObject<Element | null>, build: (env: MotionEnv) => void | (() => void), deps: DependencyList = []) {
  useLayoutEffect(() => {
    const el = scope.current;
    if (!el) return;
    const mm = gsap.matchMedia(el);
    mm.add({ motion: "(prefers-reduced-motion: no-preference)", reduce: "(prefers-reduced-motion: reduce)" }, (ctx) => {
      const reduce = !!ctx.conditions?.reduce;
      return build({ reduce });
    });
    return () => mm.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Subscribe to a media query. */
export function useMediaQuery(query: string): boolean {
  const get = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  const [match, setMatch] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

/** Fade and rise the `[data-enter]` elements inside `scope`, staggered. Re-runs when `deps` change; skipped for reduced motion. */
export function useEnter(scope: RefObject<Element | null>, deps: DependencyList = []) {
  useGsap(scope, ({ reduce }) => {
    const els = scope.current ? Array.from(scope.current.querySelectorAll("[data-enter]")) : [];
    if (reduce || els.length === 0) return;
    gsap.from(els, { opacity: 0, y: 14, duration: 0.55, stagger: 0.07, ease: "power3.out", clearProps: "opacity,transform" });
  }, deps);
}
