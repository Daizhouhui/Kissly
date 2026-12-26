import { systemClock, type Clock, type KeyValueStore, type Logger } from '../../foundation';

export type TimedValue<T> = { at: number; value: T };

export type LoadedCacheEntry<T> = { at: number; value: T };

export type TranslationCache = {
  loadEntry<T>(key: string, ttlMs: number): Promise<LoadedCacheEntry<T> | null>;
  loadEntriesMany<T>(
    keys: string[],
    ttlMs: number,
  ): Promise<Array<LoadedCacheEntry<T> | null>>;
  save(key: string, value: unknown): Promise<void>;
  saveMany(keys: string[], value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  clearPrefix(prefix: string): Promise<number>;
};

/**
 * KV-backed translation cache. Payloads keep the legacy `{ at, value }` shape
 * and logical keys (`cues:v4:...`, `title-cache:...`) so data written by the
 * previous app version stays readable through the namespaced KV adapter.
 */
export function createTranslationCache(deps: {
  kv: KeyValueStore;
  clock?: Clock;
  logger?: Logger;
}): TranslationCache {
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger;

  const loadEntry = async <T>(key: string, ttlMs: number): Promise<LoadedCacheEntry<T> | null> => {
    try {
      const entry = await deps.kv.get<TimedValue<T>>(key);
      if (!entry || typeof entry.at !== 'number' || !entry.at) return null;
      if (clock.now() - entry.at > ttlMs) {
        // A stale entry will never be read again; delete it so caches do not
        // accumulate in storage forever.
        void deps.kv.delete(key).catch((error: unknown) => {
          logger?.warn('translation cache stale delete failed', { key }, error);
        });
        return null;
      }
      return { at: entry.at, value: entry.value };
    } catch (error) {
      logger?.warn('translation cache read failed', { key }, error);
      return null;
    }
  };

  const save = async (key: string, value: unknown): Promise<void> => {
    try {
      await deps.kv.set(key, { at: clock.now(), value });
    } catch (error) {
      // A cache failure only affects the next open; subtitles already shown stay.
      logger?.warn('translation cache write failed', { key }, error);
    }
  };

  return {
    loadEntry,
    async loadEntriesMany<T>(
      keys: string[],
      ttlMs: number,
    ): Promise<Array<LoadedCacheEntry<T> | null>> {
      return Promise.all(
        keys.map((key) => (key ? loadEntry<T>(key, ttlMs) : Promise.resolve(null))),
      );
    },
    save,
    async saveMany(keys, value) {
      const uniqueKeys = Array.from(new Set(keys.filter((key) => Boolean(key))));
      if (!uniqueKeys.length) return;
      await Promise.all(uniqueKeys.map((key) => save(key, value)));
    },
    async remove(key) {
      try {
        await deps.kv.delete(key);
      } catch (error) {
        logger?.warn('translation cache delete failed', { key }, error);
      }
    },
    async clearPrefix(prefix) {
      try {
        const keys = await deps.kv.keys(prefix);
        await Promise.all(keys.map((key) => deps.kv.delete(key)));
        return keys.length;
      } catch (error) {
        logger?.warn('translation cache clear failed', { prefix }, error);
        return 0;
      }
    },
  };
}
