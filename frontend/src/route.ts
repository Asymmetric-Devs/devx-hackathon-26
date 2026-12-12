import { useEffect, useState } from "react";

export type Route = "welcome" | "agent" | "console";

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "").split("?")[0].replace(/\/+$/, "");
  if (path === "/agent") return "agent";
  if (path === "/console") return "console";
  return "welcome";
}

export const routeHref: Record<Route, string> = { welcome: "#/", agent: "#/agent", console: "#/console" };

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => { setRoute(parseRoute(location.hash)); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
