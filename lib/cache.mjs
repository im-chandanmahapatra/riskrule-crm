import { LRUCache } from "lru-cache";

/**
 * Per-instance bounded LRU caches with strict tenant/user isolation and
 * mutation-triggered invalidation. In multi-instance deployments, shared mutable
 * caches are bypassed so every node always reads fresh database state.
 */
export function createAppCache({ enabled = true } = {}) {
  const sessions = new LRUCache({ max: 500, ttl: 10_000 });
  const reference = new LRUCache({ max: 100, ttl: 30_000 });
  const dashboards = new LRUCache({ max: 200, ttl: 15_000 });
  const snapshots = new LRUCache({ max: 48, ttl: 20_000 });
  const analytics = new LRUCache({ max: 64, ttl: 30_000 });

  const stats = {
    hits: 0,
    misses: 0,
    invalidations: 0,
  };

  async function getOrSet(bucket, key, loader) {
    if (!enabled) return loader();
    const cached = bucket.get(key);
    if (cached !== undefined) {
      stats.hits += 1;
      return cached;
    }
    stats.misses += 1;
    const value = await loader();
    if (value !== undefined) bucket.set(key, value);
    return value;
  }

  return {
    enabled,
    sessions,
    reference,
    dashboards,
    snapshots,
    analytics,
    getSession(tokenDigest) {
      if (!enabled || !tokenDigest) return undefined;
      const hit = sessions.get(tokenDigest);
      if (hit !== undefined) stats.hits += 1;
      else stats.misses += 1;
      return hit;
    },
    setSession(tokenDigest, user) {
      if (!enabled || !tokenDigest || !user) return;
      sessions.set(tokenDigest, user);
    },
    invalidateSession(tokenDigest) {
      if (!tokenDigest) return;
      sessions.delete(tokenDigest);
    },
    invalidateAllSessions() {
      sessions.clear();
    },
    getReference(key, loader) {
      return getOrSet(reference, key, loader);
    },
    getDashboard(key, loader) {
      return getOrSet(dashboards, key, loader);
    },
    getAnalytics(key, loader) {
      return getOrSet(analytics, key, loader);
    },
    getSnapshot(key) {
      if (!enabled || !key) return undefined;
      const hit = snapshots.get(key);
      if (hit !== undefined) stats.hits += 1;
      else stats.misses += 1;
      return hit;
    },
    setSnapshot(key, entry) {
      if (!enabled || !key || !entry) return;
      snapshots.set(key, entry);
    },
    invalidateData() {
      stats.invalidations += 1;
      reference.clear();
      dashboards.clear();
      snapshots.clear();
      analytics.clear();
    },
    invalidateAll() {
      stats.invalidations += 1;
      sessions.clear();
      reference.clear();
      dashboards.clear();
      snapshots.clear();
      analytics.clear();
    },
    metrics() {
      return {
        enabled,
        ...stats,
        sizes: {
          sessions: sessions.size,
          reference: reference.size,
          dashboards: dashboards.size,
          snapshots: snapshots.size,
          analytics: analytics.size,
        },
      };
    },
  };
}

