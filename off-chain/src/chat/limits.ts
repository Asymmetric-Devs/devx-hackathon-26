// Small in-memory guards for the public endpoint.

/** Sliding-window limiter: at most `max` hits per `windowMs` per key. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private max: number,
    private windowMs: number,
    private now: () => number = Date.now,
  ) {}

  /** Record a hit; false when the key is over its limit. */
  allow(key: string): boolean {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.prune(t);
    return true;
  }

  private prune(t: number) {
    for (const [k, v] of this.hits) if (v.every((x) => t - x >= this.windowMs)) this.hits.delete(k);
  }
}

/** Global cap on accepted payments per window. `check` does not consume; `record` does. */
export class PaymentCap {
  private times: number[] = [];
  constructor(
    private max: number,
    private windowMs: number,
    private now: () => number = Date.now,
  ) {}

  private trim() {
    const t = this.now();
    this.times = this.times.filter((x) => t - x < this.windowMs);
  }

  hasRoom(): boolean {
    this.trim();
    return this.times.length < this.max;
  }

  record(): void {
    this.trim();
    this.times.push(this.now());
  }
}

/** Runs tasks one at a time, in call order. */
export class Mutex {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.catch(() => undefined);
    return result;
  }
}
