/** The Gemini key: the process env, else .env.local re-read at most every 10 s (so pasting it needs no restart). */
export function createKeyReader(read: () => string | undefined, now: () => number = Date.now, every = 10_000) {
  let key = "";
  let checkedAt = -Infinity;
  return () => {
    if (key) return key;
    if (now() - checkedAt >= every) {
      checkedAt = now();
      key = (read() ?? "").trim();
    }
    return key;
  };
}
