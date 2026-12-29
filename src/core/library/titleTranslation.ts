import { systemClock, type Clock, type TimerHandle } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { err, ok, toAppError, type Result } from '../foundation/result';
import { resolveTitleTranslationState } from './feedPolicy';
import type { TitleTranslationSettings, TitleTranslator } from './types';

/**
 * Title translation orchestration: scope key, bounded cache, in-flight dedupe
 * and debounced persistence. Actual translation is delegated to the injected
 * `TitleTranslator` facade (translation module); this module never imports
 * engines or credentials.
 */

export const TITLE_CACHE_LIMIT = 3000;
export const TITLE_CACHE_SAVE_DELAY_MS = 1500;
export const TITLE_CACHE_ENTRY_PREFIX = 'title-cache:';

export function hashString(value: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    const ch = value.charCodeAt(i);
    h1 ^= ch;
    h1 = (h1 * 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = (h2 * 0x01000193) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
}

/** Cache namespace for the current translation configuration. */
export function titleScopeOf(settings: TitleTranslationSettings): string {
  const activeProfile =
    settings.openaiProfiles?.find((profile) => profile.id === settings.openaiProfileId) ??
    settings.openaiProfiles?.[0];
  return JSON.stringify([
    settings.translateTitles,
    settings.titleTranslationMode,
    settings.provider,
    settings.sourceLang,
    settings.targetLang,
    settings.deepseekModel,
    settings.deepseekThinking ?? false,
    settings.siliconflowModel,
    settings.openrouterModel,
    activeProfile?.baseUrl ?? 'https://api.openai.com/v1',
    activeProfile?.model ?? 'gpt-4o-mini',
    settings.autoFreeOrder ?? [],
    settings.autoPaidOrder ?? [],
  ]);
}

export function titleCacheKey(textHash: string, targetLang: string, scope: string): string {
  return `${scope}|${targetLang}|${textHash}`;
}

export type TitleTranslationServiceOptions = {
  kv: KeyValueStore;
  translator: TitleTranslator;
  clock?: Clock;
  logger?: Logger;
  saveDelayMs?: number;
  cacheLimit?: number;
};

export type TitleTranslationService = {
  translateTitles(texts: string[], settings: TitleTranslationSettings): Promise<Result<string[]>>;
  /** Persist pending cache entries immediately (call when app backgrounds). */
  flush(): Promise<Result<void>>;
  /** Drop in-memory cache after a global cache wipe. */
  resetMemory(): void;
  getCacheSize(): number;
};

export function createTitleTranslationService(
  options: TitleTranslationServiceOptions,
): TitleTranslationService {
  const clock = options.clock ?? systemClock;
  const logger = options.logger;
  const saveDelayMs = options.saveDelayMs ?? TITLE_CACHE_SAVE_DELAY_MS;
  const cacheLimit = options.cacheLimit ?? TITLE_CACHE_LIMIT;

  // Both Maps are LRU-ordered: head = least recently used, tail = most
  // recently used. A get refreshes the entry to the tail; trim evicts the head.
  const memoryTitles = new Map<string, string>();
  let titleCache = new Map<string, string>();
  let loaded = false;
  let loadPromise: Promise<void> | null = null;
  let generation = 0;
  const inflight = new Map<string, Promise<string>>();
  const dirtyKeys = new Set<string>();
  const removedKeys = new Set<string>();
  let saveTimer: TimerHandle | undefined;
  let saveDirty = false;

  const persistChanges = async (): Promise<Result<void>> => {
    saveDirty = false;
    const dirty = Array.from(dirtyKeys);
    dirtyKeys.clear();
    const removed = Array.from(removedKeys);
    removedKeys.clear();
    try {
      for (const key of dirty) {
        const value = titleCache.get(key);
        if (typeof value === 'string') {
          await options.kv.set(`${TITLE_CACHE_ENTRY_PREFIX}${key}`, value);
        }
      }
      for (const key of removed) {
        if (!titleCache.has(key)) {
          await options.kv.delete(`${TITLE_CACHE_ENTRY_PREFIX}${key}`);
        }
      }
      return ok(undefined);
    } catch (error) {
      const appError = toAppError(error, 'storage');
      logger?.warn('title cache save failed', undefined, appError);
      return err(appError);
    }
  };

  const scheduleSave = () => {
    saveDirty = true;
    if (saveTimer !== undefined) clock.clearTimeout(saveTimer);
    saveTimer = clock.setTimeout(() => {
      saveTimer = undefined;
      if (!saveDirty || !loaded) return;
      void persistChanges();
    }, saveDelayMs);
  };

  const ensureLoaded = async (): Promise<void> => {
    if (loaded) return;
    if (!loadPromise) {
      const currentGeneration = generation;
      const load = (async () => {
        try {
          const keys = await options.kv.keys(TITLE_CACHE_ENTRY_PREFIX);
          const next = new Map<string, string>();
          for (const key of keys) {
            const value = await options.kv.get<unknown>(key);
            if (typeof value === 'string') {
              next.set(key.slice(TITLE_CACHE_ENTRY_PREFIX.length), value);
            }
          }
          if (currentGeneration !== generation) return;
          titleCache = next;
        } catch (error) {
          logger?.warn('title cache load failed', undefined, toAppError(error, 'storage'));
          if (currentGeneration !== generation) return;
          titleCache = new Map();
        }
        if (currentGeneration === generation) loaded = true;
      })().finally(() => {
        if (loadPromise === load) loadPromise = null;
      });
      loadPromise = load;
    }
    await loadPromise;
  };

  const evictLru = (cache: Map<string, string>): void => {
    for (const key of cache.keys()) {
      if (cache.size <= cacheLimit) break;
      cache.delete(key);
    }
  };

  const trimTitleCache = () => {
    for (const key of titleCache.keys()) {
      if (titleCache.size <= cacheLimit) break;
      titleCache.delete(key);
      dirtyKeys.delete(key);
      removedKeys.add(key);
    }
    evictLru(memoryTitles);
  };

  return {
    async translateTitles(texts, settings) {
      if (!resolveTitleTranslationState(settings).effective) {
        return ok([...texts]);
      }
      await ensureLoaded();
      const scope = titleScopeOf(settings);
      const target = settings.targetLang;
      const output = new Array<string>(texts.length);
      const missing: Array<{
        index: number;
        text: string;
        key: string;
        resolve: (value: string) => void;
        reject: (error: unknown) => void;
      }> = [];
      const waiters: Array<{ index: number; promise: Promise<string> }> = [];
      const newPromises = new Map<string, Promise<string>>();

      const refreshLru = (cache: Map<string, string>, key: string): void => {
        if (!cache.has(key)) return;
        const value = cache.get(key) as string;
        cache.delete(key);
        cache.set(key, value);
      };

      texts.forEach((text, index) => {
        const key = titleCacheKey(hashString(text), target, scope);
        const memoryHit = memoryTitles.get(key);
        if (memoryHit !== undefined) {
          refreshLru(memoryTitles, key);
          output[index] = memoryHit;
          return;
        }
        const persistedHit = titleCache.get(key);
        if (persistedHit !== undefined) {
          refreshLru(titleCache, key);
          output[index] = persistedHit;
          return;
        }
        const pending = inflight.get(key) ?? newPromises.get(key);
        if (pending) {
          waiters.push({ index, promise: pending });
          return;
        }
        let resolvePromise!: (value: string) => void;
        let rejectPromise!: (error: unknown) => void;
        const promise = new Promise<string>((resolve, reject) => {
          resolvePromise = resolve;
          rejectPromise = reject;
        });
        // A concurrent owner may fail before this waiter awaits it.
        void promise.catch(() => undefined);
        inflight.set(key, promise);
        newPromises.set(key, promise);
        missing.push({
          index,
          text,
          key,
          resolve: resolvePromise,
          reject: rejectPromise,
        });
      });

      if (missing.length) {
        const result = await options.translator.translate(
          missing.map((item) => item.text),
          { sourceLang: settings.sourceLang, targetLang: target },
        );
        if (!result.ok) {
          logger?.warn(
            'title translation batch failed',
            { count: missing.length, code: result.error.code, kind: result.error.kind },
            result.error,
          );
          missing.forEach((item) => {
            inflight.delete(item.key);
            item.reject(result.error);
          });
          return err(result.error);
        }
        missing.forEach((item, index) => {
          const translated = result.value[index] ?? item.text;
          output[item.index] = translated;
          memoryTitles.set(item.key, translated);
          titleCache.set(item.key, translated);
          removedKeys.delete(item.key);
          dirtyKeys.add(item.key);
          inflight.delete(item.key);
          item.resolve(translated);
        });
        trimTitleCache();
        scheduleSave();
      }

      if (waiters.length) {
        const values = await Promise.all(waiters.map((waiter) => waiter.promise));
        waiters.forEach((waiter, index) => {
          output[waiter.index] = values[index];
        });
      }
      return ok(output);
    },
    async flush() {
      if (saveTimer !== undefined) {
        clock.clearTimeout(saveTimer);
        saveTimer = undefined;
      }
      if (!saveDirty || !loaded) return ok(undefined);
      return persistChanges();
    },
    resetMemory() {
      memoryTitles.clear();
      titleCache = new Map();
      loaded = false;
      generation += 1;
      loadPromise = null;
      if (saveTimer !== undefined) {
        clock.clearTimeout(saveTimer);
        saveTimer = undefined;
      }
      saveDirty = false;
      dirtyKeys.clear();
      removedKeys.clear();
    },
    getCacheSize: () => titleCache.size,
  };
}
