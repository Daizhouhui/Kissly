import AsyncStorage from '@react-native-async-storage/async-storage';
import { CACHE_CATEGORIES, GLOBAL_CACHE_PREFIXES } from './cacheKeys';

/** F-04：缓存体积统计（不触碰用户数据键）。 */

const NS = 'kissmobile:';

export type CacheCategoryStats = {
  id: string;
  label: string;
  prefixes: string[];
  keys: number;
  bytes: number;
};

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
  }
  return result;
}

export async function getCacheStats(): Promise<{
  totalBytes: number;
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
      categories,
    };
  } catch {
    return { totalBytes: 0, categories: summarizeCacheEntries([]) };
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
    return targets.length;
  } catch {
    return 0;
  }
}