import AsyncStorage from '@react-native-async-storage/async-storage';

import { shouldPruneCacheEntry } from './cacheExpiry';

const NS = 'kissmobile:';

export async function loadJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(NS + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (error) {
    // 缓存容错：读取/解析失败只回退到默认值，不阻断 UI；按 key 告警一次留痕。
    warnStorageTolerantFailure(key, error);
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
const warnedTolerantFailureKeys = new Set<string>();
let totalWriteFailures = 0;

function describeStorageError(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return String(error);
}

/**
 * 缓存容错路径（读取/解析/清理）失败按 key 告警一次：留痕但不刷屏，
 * 也绝不把可丢弃的缓存错误升级成阻断 UI 的异常。
 */
function warnStorageTolerantFailure(key: string, error: unknown): void {
  if (warnedTolerantFailureKeys.has(key)) return;
  warnedTolerantFailureKeys.add(key);
  console.warn(
    `[storage] 缓存容错失败（key=${key}），继续走默认回退：${describeStorageError(error)}`
  );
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
  warnedTolerantFailureKeys.clear();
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
        // 单条坏项跳过即可，不能连累整族缓存被丢弃；此处为可丢弃数据，不上抛。
      }
    }
    return result;
  } catch {
    // 批量前缀读取失败：按空结果回退，避免阻断页面；错误可在单键读取路径留痕。
    return {};
  }
}

export async function removeKey(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(NS + key);
  } catch (error) {
    // 缓存项清理属于可丢弃操作：失败不阻断流程，按 key 告警一次留痕，不上抛。
    warnStorageTolerantFailure(key, error);
  }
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
    // 批量清理失败按 0 回退：过期缓存留待下次启动扫描，不阻断调用方。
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

/**
 * P0 / L13 批量写入同一译文快照到多个缓存键：
 * 只 JSON.stringify 一次、一次 AsyncStorage.multiSet 落盘，
 * 替代此前 Promise.all(keys.map(saveCached)) 导致的多次全量序列化与多次跨桥写。
 */
export async function saveCachedMany<T>(
  keys: string[],
  value: T
): Promise<void> {
  const uniqueKeys = Array.from(new Set(keys.filter((key) => Boolean(key))));
  if (!uniqueKeys.length) return;
  const raw = JSON.stringify({ at: Date.now(), value });
  try {
    await AsyncStorage.multiSet(uniqueKeys.map((key) => [NS + key, raw]));
  } catch (error) {
    for (const key of uniqueKeys) recordStorageWriteFailure(key, error);
  }
}

/**
 * P0 / L13 批量读取多个候选缓存：一次 multiGet，结果顺序与传入 keys 严格对齐。
 * 语义与 loadCachedEntry 一致：缺失/坏 JSON/无 at 返回 null（不删），过期项返回
 * null 并合并为一次 multiRemove 清理。
 */
export async function loadCachedEntriesMany<T>(
  keys: string[],
  ttlMs: number
): Promise<Array<LoadedCacheEntry<T> | null>> {
  if (!keys.length) return [];
  const uniqueKeys = Array.from(new Set(keys.filter((key) => Boolean(key))));
  let pairs: ReadonlyArray<readonly [string, string | null]> = [];
  try {
    pairs = await AsyncStorage.multiGet(uniqueKeys.map((key) => NS + key));
  } catch {
    // 批量读取失败按全 null 回退：各调用方走网络/默认值，不阻断 UI。
    return keys.map(() => null);
  }

  const rawByFullKey = new Map<string, string | null>();
  for (const [fullKey, raw] of pairs) rawByFullKey.set(fullKey, raw);

  const byKey = new Map<string, LoadedCacheEntry<T> | null>();
  const staleFullKeys: string[] = [];
  const now = Date.now();
  for (const key of uniqueKeys) {
    const fullKey = NS + key;
    const raw = rawByFullKey.get(fullKey);
    let resolved: LoadedCacheEntry<T> | null = null;
    if (raw) {
      try {
        const entry = JSON.parse(raw) as TimedValue<T> | null;
        if (entry && entry.at) {
          if (now - entry.at > ttlMs) {
            staleFullKeys.push(fullKey);
          } else {
            resolved = { at: entry.at, value: entry.value };
          }
        }
      } catch {
        // 单条坏 JSON 按缺失处理，不连累同批其他缓存项。
        resolved = null;
      }
    }
    byKey.set(key, resolved);
  }

  if (staleFullKeys.length) {
    // 过期项清理是尽力而为的后台动作：删除失败静默忽略，不回传给调用方。
    void AsyncStorage.multiRemove(staleFullKeys).catch(() => {});
  }
  return keys.map((key) => (key ? byKey.get(key) ?? null : null));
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
    // L12：分批读取并让出事件循环，避免缓存键多时单次大 multiGet + 全量同步解析卡住主线程
    const batchSize = 40;
    let removedCount = 0;
    for (let start = 0; start < matches.length; start += batchSize) {
      if (start > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      const batch = matches.slice(start, start + batchSize);
      const entries = await AsyncStorage.multiGet(batch);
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
      if (stale.length) {
        await AsyncStorage.multiRemove(stale);
        removedCount += stale.length;
      }
    }
    return removedCount;
  } catch {
    // 启动扫描失败按 0 回退：过期项下次启动再清，不阻断应用启动流程。
    return 0;
  }
}
