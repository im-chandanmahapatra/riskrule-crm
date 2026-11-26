/* Fixed-window attempt limiter. Reusable for any keyed throttle (IP, account, API key). */
export function createRateLimiter({ limit, windowMs, now = Date.now }) {
  const windows = new Map();
  const prune = (time) => {
    for (const [key, w] of windows) if (w.until <= time) windows.delete(key);
  };
  return {
    /* Records one attempt. Returns { allowed, retryAfter } where retryAfter is in seconds. */
    hit(key) {
      const time = now();
      prune(time);
      const w = windows.get(key) || { count: 0, until: time + windowMs };
      w.count++;
      windows.set(key, w);
      return {
        allowed: w.count <= limit,
        retryAfter: Math.max(1, Math.ceil((w.until - time) / 1000)),
      };
    },
    reset(key) {
      windows.delete(key);
    },
    size: () => windows.size,
  };
}
