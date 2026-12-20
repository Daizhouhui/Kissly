import AsyncStorage from '@react-native-async-storage/async-storage';
import { CACHE_CATEGORIES, GLOBAL_CACHE_PREFIXES } from './cacheKeys';
import { resetMemoryCaches } from './memoryCaches';

/** F-04：缓存体积统计（不触碰用户数据键）。 */

const NS = 'kissmobile:';

export type CacheCategoryStats = {
  id: string;
  label: string;
  prefixes: string[];
  keys: number;
  bytes: number;
  /** Non-empty translated lines stored in cue caches (captions category). */
  cachedCueLines: number;
  /** Each cue cache entry avoids at least one translation request. */
  estimatedSavedCalls: number;
};

function cueCacheUsage(raw: string | null | undefined): {
  lines: number;
  calls: number;
} | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as
      | { value?: { cues?: Array<{ translation?: unknown }> } }
      | null;
    const cues = parsed?.value?.cues;
    if (!Array.isArray(cues)) return null;
    const lines = cues.filter(
      (cue) =>
        typeof cue?.translation === 'string' && cue.translation.trim().length > 0
    ).length;
    return { lines, calls: 1 };
  } catch {
    return null;
  }
}

export function estimateStorageBytes(raw: string | null | undefined): number {
  if (!raw) return 0;
  // AsyncStorage 按 UTF-16 存储，这里按 2 字节/字符估算体积。
  return raw.length * 2;
}

export function summarizeCacheEntries(
  entries: ReadonlyArray<readonly [string, string | null]>,
  categories: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly prefixes: readonly string[];
  }> = CACHE_CATEGORIES
): CacheCategoryStats[] {
  const result = categories.map((category) => ({
    id: category.id,
    label: category.label,
    prefixes: [...category.prefixes],
    keys: 0,
    bytes: 0,
    cachedCueLines: 0,
    estimatedSavedCalls: 0,
  }));
  for (const [key, raw] of entries) {
    if (!key.startsWith(NS)) continue;
    const bare = key.slice(NS.length);
    const index = categories.findIndex((category) =>
      category.prefixes.some((prefix) => bare.startsWith(prefix))
    );
    if (index < 0) continue;
    result[index].keys += 1;
    result[index].bytes += estimateStorageBytes(raw);
    if (bare.startsWith('cues:')) {
      const usage = cueCacheUsage(raw);
      if (usage) {
        result[index].cachedCueLines += usage.lines;
        result[index].estimatedSavedCalls += usage.calls;
      }
    }
  }
  return result;
}

export async function getCacheStats(): Promise<{
  totalBytes: number;
  cachedCueLines: number;
  estimatedSavedCalls: number;
  categories: CacheCategoryStats[];
}> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const relevant = allKeys.filter((key) => {
      if (!key.startsWith(NS)) return false;
      const bare = key.slice(NS.length);
      return CACHE_CATEGORIES.some((category) =>
        category.prefixes.some((prefix) => bare.startsWith(prefix))
      );
    });
    const entries = relevant.length
      ? await AsyncStorage.multiGet(relevant)
      : [];
    const categories = summarizeCacheEntries(entries);
    return {
      totalBytes: categories.reduce((sum, item) => sum + item.bytes, 0),
      cachedCueLines: categories.reduce(
        (sum, item) => sum + item.cachedCueLines,
        0
      ),
      estimatedSavedCalls: categories.reduce(
        (sum, item) => sum + item.estimatedSavedCalls,
        0
      ),
      categories,
    };
  } catch {
    return {
      totalBytes: 0,
      cachedCueLines: 0,
      estimatedSavedCalls: 0,
      categories: summarizeCacheEntries([]),
    };
  }
}

export function formatBytes(bytes: number): string {
  const value = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

export { GLOBAL_CACHE_PREFIXES };
export async function clearAllCacheCategories(): Promise<number> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const prefixes = GLOBAL_CACHE_PREFIXES as readonly string[];
    const targets = keys.filter((key) => {
      if (!key.startsWith(NS)) return false;
      const bare = key.slice(NS.length);
      return prefixes.some((prefix) => bare.startsWith(prefix));
    });
    if (targets.length) await AsyncStorage.multiRemove(targets);
    await resetMemoryCaches();
    return targets.length;
  } catch {
    return 0;
  }
}

export async function clearCacheCategory(id: string): Promise<number> {
  const category = CACHE_CATEGORIES.find((item) => item.id === id);
  if (!category) return 0;
  try {
    const keys = await AsyncStorage.getAllKeys();
    const targets = keys.filter((key) => {
      if (!key.startsWith(NS)) return false;
      const bare = key.slice(NS.length);
      return category.prefixes.some((prefix) => bare.startsWith(prefix));
    });
    if (targets.length) await AsyncStorage.multiRemove(targets);
    await resetMemoryCaches();
    return targets.length;
  } catch {
    return 0;
  }
}