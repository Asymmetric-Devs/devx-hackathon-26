/** Pure helpers for the mobile menu and for shortening long mono text. */
export type MenuEvent = "toggle" | "escape" | "route" | "wide" | "outside";

export const menuNext = (open: boolean, ev: MenuEvent): boolean => (ev === "toggle" ? !open : false);

/**
 * Focus trap: given the focused index among `count` focusable items, return the index to force
 * focus onto, or null when the browser's own Tab order already stays inside the sheet.
 */
export function trapIndex(active: number, count: number, shift: boolean): number | null {
  if (count <= 0) return null;
  if (active < 0) return shift ? count - 1 : 0;
  if (!shift && active === count - 1) return 0;
  if (shift && active === 0) return count - 1;
  return null;
}

/** "ab12cd34…56aa99": keep the head and tail, drop the middle. Short text is returned unchanged. */
export function truncateMiddle(s: string, head = 8, tail = 6): string {
  return s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`;
}
