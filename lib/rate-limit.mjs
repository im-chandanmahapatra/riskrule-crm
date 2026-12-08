import { fail } from "../validation.mjs";

/* Fixed-window attempt limiter with bounded memory and optional SQLite/PostgreSQL persistence
   so brute-force sign-in throttling survives restarts and serverless cold starts. */
const MAX_IN_MEMORY_KEYS = 10_000;

export function createRateLimiter({ limit, windowMs, now = Date.now }) {
  const windows = new Map();
  const prune = (time) => {
    for (const [key, w] of windows) if (w.until <= time) windows.delete(key);
  };
  return {
    hit(key) {
      const time = now();
      prune(time);
      if (!windows.has(key) && windows.size >= MAX_IN_MEMORY_KEYS) {
        const oldest = windows.keys().next().value;
        if (oldest) windows.delete(oldest);
      }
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

export function enforceRateLimit(limiter, key, res, message = "Too many requests. Try again later.") {
  const result = limiter.hit(key);
  if (!result.allowed) {
    res.setHeader("Retry-After", String(result.retryAfter));
    fail(message, 429);
  }
}

export async function hitPersistentRateLimit(
  q,
  scopeKey,
  { limit, windowMs, nowMs = Date.now() },
) {
  const [row] = await q(
    "SELECT * FROM auth_rate_limits WHERE scope_key=?",
    scopeKey,
  );
  const windowStartMs = row ? Date.parse(row.windowStart) : 0;
  const expired = !row || !Number.isFinite(windowStartMs) || nowMs - windowStartMs >= windowMs;
  if (expired) {
    const startIso = new Date(nowMs).toISOString();
    const untilIso = new Date(nowMs + windowMs).toISOString();
    if (row) {
      await q(
        "UPDATE auth_rate_limits SET attempts=1,window_start=?,locked_until=? WHERE scope_key=?",
        startIso,
        untilIso,
        scopeKey,
      );
    } else {
      await q(
        "INSERT INTO auth_rate_limits(scope_key,attempts,window_start,locked_until) VALUES(?,?,?,?)",
        scopeKey,
        1,
        startIso,
        untilIso,
      );
    }
    return { allowed: true, retryAfter: Math.ceil(windowMs / 1000) };
  }
  const nextAttempts = Number(row.attempts || 0) + 1;
  await q(
    "UPDATE auth_rate_limits SET attempts=? WHERE scope_key=?",
    nextAttempts,
    scopeKey,
  );
  const untilMs = windowStartMs + windowMs;
  return {
    allowed: nextAttempts <= limit,
    retryAfter: Math.max(1, Math.ceil((untilMs - nowMs) / 1000)),
  };
}

export async function resetPersistentRateLimit(q, scopeKey) {
  await q("DELETE FROM auth_rate_limits WHERE scope_key=?", scopeKey);
}
