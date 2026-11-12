/**
 * A tiny in-memory cache that remembers one async value for `ttlMs`.
 * Host-neutral: it lives in the server process (or Worker isolate), so it only
 * saves repeat work between requests that land on the same instance.
 * A failed load is never cached, and concurrent callers share one load.
 * `now` is injectable so tests can fast-forward.
 */
export function ttlCache<T>(load: () => Promise<T>, ttlMs: number, now: () => number = Date.now) {
  let entry: { value: Promise<T>; expiresAt: number } | null = null;

  function get(): Promise<T> {
    const t = now();
    if (entry && t < entry.expiresAt) return entry.value;
    const value = load();
    const current = { value, expiresAt: t + ttlMs };
    entry = current;
    value.catch(() => {
      if (entry === current) entry = null;
    });
    return value;
  }

  function clear() {
    entry = null;
  }

  return { get, clear };
}
