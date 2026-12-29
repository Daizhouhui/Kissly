import { systemClock, type Clock } from '../foundation/clock';

export type BoundedTtlCacheOptions<V extends { at?: number }> = {
  /** Hard ceiling on resident entries. Once reached, least-recently-used entries are evicted first. */
  maxEntries: number;
  /** Entries older than this are treated as stale and pruned on access/insert. Omit to disable TTL pruning. */
  ttlMs?: number;
  clock?: Clock;
};

export type BoundedTtlCache<V extends { at?: number }> = {
  get(key: string): V | undefined;
  set(key: string, entry: V): void;
  delete(key: string): void;
  clear(): void;
  size(): number;
};

/**
 * In-memory TTL + LRU bounded cache.
 *
 * Mirrors the previous plain `Map` semantics: entries carry their own `at`
 * timestamp and the caller keeps controlling the persisted data shape. This
 * cache only bounds resident memory and prunes stale entries; the cache key
 * format and stored value shape are preserved unchanged.
 */
export function createBoundedTtlCache<V extends { at?: number }>(
  options: BoundedTtlCacheOptions<V>,
): BoundedTtlCache<V> {
  const maxEntries = Math.max(1, Math.floor(options.maxEntries));
  const ttlMs = options.ttlMs;
  const clock = options.clock ?? systemClock;
  const map = new Map<string, V>();

  const isStale = (entry: V, now: number): boolean =>
    ttlMs !== undefined && entry.at !== undefined && now - entry.at >= ttlMs;

  const pruneStale = (now: number): void => {
    if (ttlMs === undefined) return;
    for (const [key, entry] of map) {
      if (isStale(entry, now)) map.delete(key);
    }
  };

  const get = (key: string): V | undefined => {
    const entry = map.get(key);
    if (!entry) return undefined;
    const now = clock.now();
    if (isStale(entry, now)) {
      map.delete(key);
      return undefined;
    }
    // Refresh LRU position: delete then re-insert moves the entry to the tail.
    map.delete(key);
    map.set(key, entry);
    return entry;
  };

  const set = (key: string, entry: V): void => {
    pruneStale(clock.now());
    if (map.has(key)) map.delete(key);
    while (map.size >= maxEntries) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
    map.set(key, entry);
  };

  const deleteEntry = (key: string): void => {
    map.delete(key);
  };

  const clear = (): void => {
    map.clear();
  };

  return { get, set, delete: deleteEntry, clear, size: () => map.size };
}
