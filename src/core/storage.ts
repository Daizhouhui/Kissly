import AsyncStorage from '@react-native-async-storage/async-storage';

import { shouldPruneCacheEntry } from './cacheExpiry';

const NS = 'kissmobile:';

export async function loadJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(NS + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export type StorageWriteFailureInfo = {
  key: string;
  count: number;
  lastAt: number;
  lastError: string;
};

const writeFailures = new Map<string, StorageWriteFailureInfo>();
const warnedWriteFailureKeys = new Set<string>();
let totalWriteFailures = 0;

function describeStorageError(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return String(error);
}

/** 记录一次持久化写入失败：按 key 内存计数，同一 key 只告警一次。 */
export function recordStorageWriteFailure(
  key: string,
  error: unknown,
  now: number = Date.now()
): void {
  totalWriteFailures += 1;
  const previous = writeFailures.get(key);
  const message = describeStorageError(error);
  writeFailures.set(key, {
    key,
    count: (previous?.count ?? 0) + 1,
    lastAt: now,
    lastError: message,
  });
  if (!warnedWriteFailureKeys.has(key)) {
    warnedWriteFailureKeys.add(key);
    console.warn(
      `[storage] 写入失败（key=${key}），后续该 key 的失败只计数不再刷屏：${message}`
    );
  }
}

/** 供“关于/诊断”页展示的写入失败统计快照。 */
export function getStorageWriteFailureStats(): {
  total: number;
  failures: StorageWriteFailureInfo[];
} {
  return {
    total: totalWriteFailures,
    failures: Array.from(writeFailures.values())
      .map((item) => ({ ...item }))
      .sort((a, b) => b.lastAt - a.lastAt),
  };
}

export function resetStorageWriteFailureStats(): void {
  writeFailures.clear();
  warnedWriteFailureKeys.clear();
  totalWriteFailures = 0;
}

export async function saveJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(NS + key, JSON.stringify(value));
  } catch (error) {
    // Caching must never break the UI, but the failure must leave a trace.
    recordStorageWriteFailure(key, error);
  }
}

/** Write multiple JSON values in one AsyncStorage pass. Returns false on failure. */
export async function saveJsonEntries(
  entries: Array<[string, unknown]>
): Promise<boolean> {
  if (!entries.length) return true;
  try {
    await AsyncStorage.multiSet(
      entries.map(([key, value]) => [NS + key, JSON.stringify(value)])
    );
    return true;
  } catch (error) {
    for (const [key] of entries) recordStorageWriteFailure(key, error);
    return false;
  }
}

/** Load every JSON value whose key starts with prefix, stripping the prefix. */
export async function loadJsonEntriesByPrefix<T>(
  prefix: string
): Promise<Record<string, T>> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const fullPrefix = NS + prefix;
    const keys = allKeys.filter((key) => key.startsWith(fullPrefix));
    if (!keys.length) return {};
    const pairs = await AsyncStorage.multiGet(keys);
    const result: Record<string, T> = {};
    for (const [key, raw] of pairs) {
      if (!raw) continue;
      try {
        result[key.slice(fullPrefix.length)] = JSON.parse(raw) as T;
      } catch {
        // Skip malformed entries instead of dropping the whole cache.
      }
    }
    return result;
  } catch {
    return {};
  }
}

export async function removeKey(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(NS + key);
  } catch {}
}

export async function removeKeysByPrefix(prefix: string): Promise<void> {
  await removeKeysByPrefixes([prefix]);
}

/** Remove several cache families in one AsyncStorage pass. */
export async function removeKeysByPrefixes(prefixes: string[]): Promise<number> {
  if (!prefixes.length) return 0;
  try {
    const keys = await AsyncStorage.getAllKeys();
    const targets = keys.filter((key) =>
      prefixes.some((prefix) => key.startsWith(NS + prefix))
    );
    if (targets.length) await AsyncStorage.multiRemove(targets);
    return targets.length;
  } catch {
    return 0;
  }
}

export type TimedValue<T> = { at: number; value: T };

export type LoadedCacheEntry<T> = { at: number; value: T };

export async function loadCachedEntry<T>(
  key: string,
  ttlMs: number
): Promise<LoadedCacheEntry<T> | null> {
  const entry = await loadJson<TimedValue<T> | null>(key, null);
  if (!entry || !entry.at) return null;
  if (Date.now() - entry.at > ttlMs) {
    // A stale entry will never be read again. Delete it so captions, feeds and
    // translations do not accumulate in AsyncStorage forever.
    void removeKey(key);
    return null;
  }
  return { at: entry.at, value: entry.value };
}

export async function loadCached<T>(
  key: string,
  ttlMs: number
): Promise<T | null> {
  const entry = await loadCachedEntry<T>(key, ttlMs);
  return entry?.value ?? null;
}

export async function saveCached<T>(key: string, value: T): Promise<void> {
  await saveJson(key, { at: Date.now(), value });
}

export type CachePruneRule = {
  prefix: string;
  ttlMs: number;
  /** More specific prefixes that must survive this rule (for example a
   * long-lived snapshot stored beside short-lived channel entries). */
  excludePrefixes?: string[];
};

/**
 * One startup sweep deletes expired entries that may never be read again,
 * including caches written with an older key format.
 */
export async function pruneExpiredCaches(
  rules: CachePruneRule[]
): Promise<number> {
  if (!rules.length) return 0;
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const matches = allKeys.filter((key) =>
      rules.some(
        (rule) =>
          key.startsWith(NS + rule.prefix) &&
          !(rule.excludePrefixes ?? []).some((prefix) =>
            key.startsWith(NS + prefix)
          )
      )
    );
    if (!matches.length) return 0;
    const entries = await AsyncStorage.multiGet(matches);
    const stale: string[] = [];
    for (const [key, raw] of entries) {
      if (!raw) continue;
      const rule = rules.find(
        (item) =>
          key.startsWith(NS + item.prefix) &&
          !(item.excludePrefixes ?? []).some((prefix) =>
            key.startsWith(NS + prefix)
          )
      );
      if (!rule) continue;
      if (shouldPruneCacheEntry(raw, rule.ttlMs)) stale.push(key);
    }
    if (stale.length) await AsyncStorage.multiRemove(stale);
    return stale.length;
  } catch {
    return 0;
  }
}
