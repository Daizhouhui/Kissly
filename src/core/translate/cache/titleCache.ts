import {
  systemClock,
  type Clock,
  type KeyValueStore,
  type Logger,
  type TimerHandle,
} from '../../foundation';
import {
  TITLE_CACHE_ENTRY_PREFIX,
  TITLE_CACHE_LIMIT,
  TITLE_CACHE_SAVE_DELAY_MS,
} from '../constants';

export type TitleCache = {
  ensureLoaded(): Promise<void>;
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  flush(): Promise<void>;
  reset(): void;
  size(): number;
};

/**
 * Bounded title translation cache. Entries are persisted individually under
 * `title-cache:<key>`; writes are debounced so a burst of title translations
 * lands as one batch of dirty keys instead of rewriting the whole cache.
 */
export function createTitleCache(deps: {
  kv: KeyValueStore;
  clock?: Clock;
  logger?: Logger;
  limit?: number;
  saveDelayMs?: number;
  prefix?: string;
}): TitleCache {
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger;
  const limit = deps.limit ?? TITLE_CACHE_LIMIT;
  const saveDelayMs = deps.saveDelayMs ?? TITLE_CACHE_SAVE_DELAY_MS;
  const prefix = deps.prefix ?? TITLE_CACHE_ENTRY_PREFIX;

  let loaded = false;
  let loadPromise: Promise<void> | null = null;
  let generation = 0;
  let entries: Record<string, string> = {};
  let saveTimer: TimerHandle | null = null;
  let dirty = false;
  const dirtyKeys = new Set<string>();
  const removedKeys = new Set<string>();

  const persistChanges = async (): Promise<void> => {
    dirty = false;
    const toWrite = Array.from(dirtyKeys);
    dirtyKeys.clear();
    const toRemove = Array.from(removedKeys);
    removedKeys.clear();
    await Promise.all([
      ...toWrite.map(async (key) => {
        const value = entries[key];
        if (typeof value !== 'string') return;
        try {
          await deps.kv.set(`${prefix}${key}`, value);
        } catch (error) {
          logger?.warn('title cache write failed', { key }, error);
        }
      }),
      ...toRemove.map(async (key) => {
        if (key in entries) return;
        try {
          await deps.kv.delete(`${prefix}${key}`);
        } catch (error) {
          logger?.warn('title cache delete failed', { key }, error);
        }
      }),
    ]);
  };

  const scheduleSave = (): void => {
    dirty = true;
    if (saveTimer !== null) clock.clearTimeout(saveTimer);
    saveTimer = clock.setTimeout(() => {
      saveTimer = null;
      if (!dirty || !loaded) return;
      void persistChanges();
    }, saveDelayMs);
  };

  const trim = (): void => {
    const keys = Object.keys(entries);
    if (keys.length <= limit) return;
    for (const key of keys.slice(0, keys.length - limit)) {
      delete entries[key];
      dirtyKeys.delete(key);
      removedKeys.add(key);
    }
  };

  return {
    async ensureLoaded() {
      if (loaded) return;
      if (!loadPromise) {
        const currentGeneration = generation;
        const load = (async () => {
          try {
            const keys = await deps.kv.keys(prefix);
            const loadedEntries: Record<string, string> = {};
            for (const fullKey of keys) {
              const value = await deps.kv.get<unknown>(fullKey);
              if (typeof value === 'string') {
                loadedEntries[fullKey.slice(prefix.length)] = value;
              }
            }
            if (currentGeneration !== generation) return;
            entries = loadedEntries;
            loaded = true;
          } catch (error) {
            logger?.warn('title cache load failed', undefined, error);
            if (currentGeneration === generation) loaded = true;
          }
        })().finally(() => {
          if (loadPromise === load) loadPromise = null;
        });
        loadPromise = load;
      }
      await loadPromise;
    },
    get(key) {
      return entries[key];
    },
    set(key, value) {
      entries[key] = value;
      removedKeys.delete(key);
      dirtyKeys.add(key);
      trim();
      scheduleSave();
    },
    async flush() {
      if (saveTimer !== null) {
        clock.clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (!dirty || !loaded) return;
      await persistChanges();
    },
    reset() {
      entries = {};
      loaded = false;
      generation += 1;
      loadPromise = null;
      if (saveTimer !== null) {
        clock.clearTimeout(saveTimer);
        saveTimer = null;
      }
      dirty = false;
      dirtyKeys.clear();
      removedKeys.clear();
    },
    size() {
      return Object.keys(entries).length;
    },
  };
}
