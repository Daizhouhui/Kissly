import { findCueIndexAt } from '../cueIndex';
import { tr } from '../i18n';
import { getSecret } from '../secrets';
import { getSettings } from '../store';
import { resolveRequestTimeoutMs } from '../requestTimeout';
import {
  loadCachedEntry,
  loadJson,
  loadJsonEntriesByPrefix,
  removeKey,
  saveCached,
  saveJsonEntries,
} from '../storage';
import { Cue, ProviderId } from '../types';
import { hashString } from '../utils';
import {
  autoCacheProviders,
  buildProviderChain,
  isPaidFallbackProvider,
} from './autoOrder';
import { aiTranslate, deepseekConfig, openaiConfig, openrouterConfig, siliconflowConfig } from './ai';
import { cueCacheKeyForProvider, titleCacheKey } from './cacheKey';
import { pickBestCueCache } from './cacheSelection';
import { getActiveOpenAiKey } from './credentials';
import { googleTranslate } from './google';
import { google2Translate } from './google2';
import { microsoftTranslate } from './microsoft';
import { cueBatchRanges, pickNextCueBatch } from './schedule';
import {
  planProviderAttempts,
  recordProviderFallback,
} from './engineHealth';
import { isProviderCoolingDown } from './requestGate';
import { systemTranslateTexts } from './system';

export type TranslateOptions = {
  from?: string;
  to?: string;
  contextTitle?: string;
  /** Lets a caller (for example a screen that was left) stop between batches. */
  shouldStop?: () => boolean;
  /** Bypass saved batches for an explicit "translate again" action. */
  ignoreCache?: boolean;
  /**
   * Initial playback position, in seconds. Callers that can supply a live
   * position should also set `getAnchorTime` so a seek can reprioritize the
   * batches that have not started yet.
   */
  anchorTime?: number;
  /** Read the current playback position for dynamic re-prioritization. */
  getAnchorTime?: () => number;
  /**
   * Called before the first paid fallback attempt after a free engine fails.
   * Resolve false to cancel the paid fallback for this call.
   */
  confirmPaidFallback?: (provider: ProviderId) => Promise<boolean>;
};

export type CueTranslationProgress = (
  cues: Cue[],
  provider: ProviderId
) => void;

/**
 * Translations are kept much longer than source captions in practice: users
 * reopen long videos repeatedly, and re-calling a provider for every open is
 * both slow and rate-limit prone.
 */
const CUE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * Twelve lines still fit in one AI request after the 1600-character cap while
 * cutting the request count by a third compared with the old size of eight.
 */
const TRANSLATE_BATCH_SIZE = 12;
/**
 * Two requests in flight is the safe middle ground for DeepSeek RPM/TPM limits:
 * meaningful speedup without the 429 noise that three or more can cause.
 */
const TRANSLATE_CONCURRENCY = 2;
/** A delayed retry is allowed for one transient batch failure. */
const TRANSLATE_RETRY_DELAY_MS = 2000;

const memoryTitles = new Map<string, string>();
let titleCacheLoaded = false;
let titleCache: Record<string, string> = {};
let titleCacheLoad: Promise<void> | null = null;
let titleCacheGeneration = 0;
const titleInflight = new Map<string, Promise<string>>();
/** Keep the permanent title cache bounded so AsyncStorage does not grow forever. */
const TITLE_CACHE_LIMIT = 3000;
/** O-4/O-6: 每条标题缓存独立落盘，合并 1.5s 内的多次翻译只写 dirty 项。 */
const TITLE_CACHE_SAVE_DELAY_MS = 1500;
const TITLE_CACHE_ENTRY_PREFIX = 'title-cache:';
let titleCacheSaveTimer: ReturnType<typeof setTimeout> | null = null;
let titleCacheSaveDirty = false;
const titleCacheDirtyKeys = new Set<string>();
const titleCacheRemovedKeys = new Set<string>();

function persistTitleCacheChanges() {
  titleCacheSaveDirty = false;
  const dirtyKeys = Array.from(titleCacheDirtyKeys);
  titleCacheDirtyKeys.clear();
  const removedKeys = Array.from(titleCacheRemovedKeys);
  titleCacheRemovedKeys.clear();
  const entries: Array<[string, string]> = [];
  for (const key of dirtyKeys) {
    const value = titleCache[key];
    if (typeof value === 'string') {
      entries.push([`${TITLE_CACHE_ENTRY_PREFIX}${key}`, value]);
    }
  }
  if (entries.length) {
    saveJsonEntries(entries).catch(() => {});
  }
  for (const key of removedKeys) {
    if (!(key in titleCache)) {
      removeKey(`${TITLE_CACHE_ENTRY_PREFIX}${key}`).catch(() => {});
    }
  }
}

function scheduleTitleCacheSave() {
  titleCacheSaveDirty = true;
  if (titleCacheSaveTimer) clearTimeout(titleCacheSaveTimer);
  titleCacheSaveTimer = setTimeout(() => {
    titleCacheSaveTimer = null;
    if (!titleCacheSaveDirty || !titleCacheLoaded) return;
    persistTitleCacheChanges();
  }, TITLE_CACHE_SAVE_DELAY_MS);
}

/** 立即落盘尚未保存的标题缓存（可在应用退后台时调用）。 */
export function flushTitleCacheSave(): void {
  if (titleCacheSaveTimer) {
    clearTimeout(titleCacheSaveTimer);
    titleCacheSaveTimer = null;
  }
  if (!titleCacheSaveDirty || !titleCacheLoaded) return;
  persistTitleCacheChanges();
}

async function ensureTitleCache(): Promise<void> {
  if (titleCacheLoaded) return;
  if (!titleCacheLoad) {
    const generation = titleCacheGeneration;
    const load = (async () => {
      const legacy = await loadJson<Record<string, string>>('title-cache', {});
      const entries = await loadJsonEntriesByPrefix<string>(TITLE_CACHE_ENTRY_PREFIX);
      if (generation !== titleCacheGeneration) return;
      const merged: Record<string, string> = {};
      if (legacy && typeof legacy === 'object') {
        for (const [key, value] of Object.entries(legacy)) {
          if (typeof value === 'string') merged[key] = value;
        }
      }
      for (const [key, value] of Object.entries(entries)) {
        if (typeof value === 'string') merged[key] = value;
      }
      titleCache = merged;
      titleCacheLoaded = true;
      // Migrate the single legacy JSON table into per-entry keys once.
      const legacyEntries = Object.entries(legacy ?? {}).filter(
        (item): item is [string, string] => typeof item[1] === 'string'
      );
      if (legacyEntries.length) {
        const migrated = await saveJsonEntries(
          legacyEntries.map(([key, value]) => [
            `${TITLE_CACHE_ENTRY_PREFIX}${key}`,
            value,
          ])
        );
        if (migrated && generation === titleCacheGeneration) {
          await removeKey('title-cache');
        }
      }
    })().finally(() => {
      if (titleCacheLoad === load) titleCacheLoad = null;
    });
    titleCacheLoad = load;
  }
  await titleCacheLoad;
}

/** Drop the in-memory title cache after a global cache wipe. */
export function resetTranslationCacheMemory() {
  memoryTitles.clear();
  titleCache = {};
  titleCacheLoaded = false;
  titleCacheGeneration += 1;
  titleCacheLoad = null;
  if (titleCacheSaveTimer) {
    clearTimeout(titleCacheSaveTimer);
    titleCacheSaveTimer = null;
  }
  titleCacheSaveDirty = false;
  titleCacheDirtyKeys.clear();
  titleCacheRemovedKeys.clear();
}

function trimTitleCache() {
  const keys = Object.keys(titleCache);
  if (keys.length <= TITLE_CACHE_LIMIT) return;
  for (const key of keys.slice(0, keys.length - TITLE_CACHE_LIMIT)) {
    delete titleCache[key];
    titleCacheDirtyKeys.delete(key);
    titleCacheRemovedKeys.add(key);
  }
  const memoryKeys = Array.from(memoryTitles.keys());
  for (const key of memoryKeys.slice(0, Math.max(0, memoryKeys.length - TITLE_CACHE_LIMIT))) {
    memoryTitles.delete(key);
  }
}

async function translateWithProvider(
  provider: ProviderId,
  texts: string[],
  from: string,
  to: string,
  contextTitle: string | undefined,
  timeoutMs: number
): Promise<string[]> {
  if (provider === 'system') {
    return systemTranslateTexts(texts, from, to, timeoutMs);
  }
  if (provider === 'microsoft') {
    return microsoftTranslate(texts, from, to, timeoutMs);
  }
  if (provider === 'google') {
    return googleTranslate(texts, from, to, timeoutMs);
  }
  if (provider === 'google2') {
    return google2Translate(texts, from, to, timeoutMs);
  }
  if (provider === 'deepseek') {
    const key = await getSecret('deepseek');
    const settings = getSettings();
    return aiTranslate(
      deepseekConfig(
        key,
        settings.deepseekModel,
        timeoutMs,
        settings.deepseekThinking
      ),
      texts,
      from,
      to,
      contextTitle
    );
  }
  if (provider === 'siliconflow') {
    const key = await getSecret('siliconflow');
    const settings = getSettings();
    return aiTranslate(
      siliconflowConfig(key, settings.siliconflowModel, timeoutMs),
      texts,
      from,
      to,
      contextTitle
    );
  }
  if (provider === 'openrouter') {
    const key = await getSecret('openrouter');
    const settings = getSettings();
    return aiTranslate(
      openrouterConfig(key, settings.openrouterModel, timeoutMs),
      texts,
      from,
      to,
      contextTitle
    );
  }
  if (provider === 'openai') {
    const settings = getSettings();
    const key = await getActiveOpenAiKey(settings);
    return aiTranslate(
      openaiConfig(
        key,
        settings.openaiBaseUrl,
        settings.openaiModel,
        timeoutMs
      ),
      texts,
      from,
      to,
      contextTitle
    );
  }
  throw new Error(tr('未知翻译引擎 {provider}', { provider }));
}

export async function translateTexts(
  texts: string[],
  options: TranslateOptions = {}
): Promise<{ texts: string[]; provider: ProviderId }> {
  const settings = getSettings();
  const from = options.from ?? settings.sourceLang;
  const to = options.to ?? settings.targetLang;
  const timeout = resolveRequestTimeoutMs(settings);

  // Auto uses the user's free order, then the paid order when fallback is
  // enabled. Manual free engines keep the same paid safety net; manual paid
  // engines never switch to another provider behind the user's back.
  const tryList = buildProviderChain(settings);

  // P2-1：调用方（播放器 session/页面）停止后，未发出的批次立即放弃，
  // 不再等冷却或轮询下一个引擎。
  if (options.shouldStop?.()) throw stoppedError();

  // A-2: 候选引擎健康规划收进 engineHealth.ts。
  // 若全部候选引擎都在冷却，等最早恢复的那一个；否则直接跳过冷却引擎走下一个，
  // 避免每个 batch 都先卡在冷却门里等完再发一次 429。
  const plan = planProviderAttempts(tryList);
  if (plan.waitMs > 0) {
    await wait(plan.waitMs, options.shouldStop);
    if (options.shouldStop?.()) throw stoppedError();
  }

  let lastError: unknown = null;
  let paidFallbackConfirmed = settings.paidFallbackConfirmed === true;
  // F-05：记录本次链路上因冷却跳过或请求失败的引擎，成功切换后发一次降级提示。
  let coolingSkipped: ProviderId | null = null;
  let failedProvider: ProviderId | null = null;
  for (const { provider } of plan.attempts) {
    if (options.shouldStop?.()) throw stoppedError();
    if (isProviderCoolingDown(provider)) {
      coolingSkipped ??= provider;
      lastError = lastError ?? new Error(tr('翻译引擎 {provider} 冷却中', { provider }));
      continue;
    }
    if (
      !paidFallbackConfirmed &&
      isPaidFallbackProvider(settings, provider) &&
      options.confirmPaidFallback
    ) {
      const confirmed = await options.confirmPaidFallback(provider);
      if (options.shouldStop?.()) throw stoppedError();
      if (!confirmed) {
        throw new Error(tr('已取消付费引擎兜底'));
      }
      paidFallbackConfirmed = true;
    }
    try {
      if (provider === 'deepseek') {
        const key = await getSecret('deepseek');
        if (!key) continue;
      }
      if (provider === 'siliconflow') {
        const key = await getSecret('siliconflow');
        if (!key) continue;
      }
      if (provider === 'openrouter') {
        const key = await getSecret('openrouter');
        if (!key) continue;
      }
      if (provider === 'openai') {
        const key = await getActiveOpenAiKey(getSettings());
        if (!key) continue;
      }
      const translated = await translateWithProvider(
        provider,
        texts,
        from,
        to,
        options.contextTitle,
        timeout
      );
      const degradedFrom = coolingSkipped ?? (failedProvider && failedProvider !== provider ? failedProvider : null);
      if (degradedFrom) {
        recordProviderFallback(
          degradedFrom,
          provider,
          coolingSkipped ? 'cooling' : 'failed'
        );
      }
      return { texts: translated, provider };
    } catch (error) {
      failedProvider ??= provider;
      lastError = error;
    }
  }
  throw lastError ?? new Error(tr('所有翻译引擎都不可用'));
}

export async function translateOne(
  text: string,
  options: TranslateOptions = {}
): Promise<string> {
  const result = await translateTexts([text], options);
  return result.texts[0] ?? text;
}

function cueAnchorIndex(cues: Cue[], options: TranslateOptions): number {
  let liveTime: number | undefined;
  try {
    liveTime = options.getAnchorTime?.();
  } catch {
    liveTime = undefined;
  }
  const time =
    typeof liveTime === 'number' && Number.isFinite(liveTime)
      ? liveTime
      : options.anchorTime;
  if (typeof time !== 'number' || !Number.isFinite(time)) return -1;
  return findCueIndexAt(cues, time);
}

function timeoutLike(error: unknown): boolean {
  const name = (error as { name?: unknown })?.name;
  if (name === 'AbortError' || name === 'HttpTimeoutError' || name === 'TimeoutError') {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /timeout|timed out|aborted|超时/i.test(message);
}

function retryableBatchError(error: unknown): boolean {
  // The AI layer already splits a timed-out batch, so retrying the whole batch
  // here would double the worst-case wait. 429s and transient server errors are
  // worth one delayed retry after the other worker has made progress.
  if (timeoutLike(error)) return false;
  const status = (error as { status?: unknown })?.status;
  if (typeof status !== 'number') return true;
  return status === 429 || status >= 500;
}

function wait(ms: number, shouldStop?: () => boolean) {
  return new Promise<void>((resolve) => {
    const startedAt = Date.now();
    const tick = () => {
      if (shouldStop?.() || Date.now() - startedAt >= ms) {
        resolve();
        return;
      }
      setTimeout(tick, Math.min(50, ms));
    };
    tick();
  });
}

function stoppedError(): Error {
  const error = new Error(tr('翻译已停止'));
  error.name = 'AbortError';
  return error;
}

export async function translateCueList(
  videoId: string,
  cues: Cue[],
  trackKey: string,
  options: TranslateOptions = {},
  onProgress?: CueTranslationProgress
): Promise<{ cues: Cue[]; provider: ProviderId; untranslated: number }> {
  const settings = getSettings();
  const from = options.from ?? settings.sourceLang;
  const to = options.to ?? settings.targetLang;
  const autoMode = settings.provider === 'auto';
  const cacheProviders: ProviderId[] = autoMode
    ? autoCacheProviders()
    : buildProviderChain(settings);
  const cacheKeys = Array.from(
    new Set(
      cacheProviders.map((provider) =>
        cueCacheKeyForProvider(videoId, trackKey, from, to, settings, provider)
      )
    )
  );
  // Auto mode is free to reuse a translation made with any saved OpenAI
  // profile, even when another profile is currently selected.
  if (autoMode) {
    for (const profile of settings.openaiProfiles) {
      cacheKeys.push(
        cueCacheKeyForProvider(
          videoId,
          trackKey,
          from,
          to,
          {
            ...settings,
            openaiBaseUrl: profile.baseUrl,
            openaiModel: profile.model,
          },
          'openai'
        )
      );
    }
  }
  const uniqueCacheKeys = Array.from(new Set(cacheKeys));

  // Auto mode can reuse a complete translation produced earlier by any engine,
  // even one the user no longer has in the current order. Manual mode stays
  // scoped to the engine the user picked.
  const cacheEntries = options.ignoreCache
    ? []
    : await Promise.all(
        uniqueCacheKeys.map((key) =>
          loadCachedEntry<{ cues: Cue[]; provider: ProviderId }>(
            key,
            CUE_CACHE_TTL_MS
          )
        )
      );
  const cached = pickBestCueCache(cues, cacheEntries);

  const translations = cached?.translations ?? cues.map(() => '');
  let provider: ProviderId | null = cached?.provider ?? null;

  const build = (values: string[]): Cue[] =>
    cues.map((cue, index) => ({
      ...cue,
      translation: values[index] ?? '',
    }));
  // Empty caption lines do not need a provider request. Asking a model to
  // translate "" is one of the easiest ways to make it return fewer items than
  // requested and trigger a false "条数不匹配".
  const sourceNeedsTranslation = (index: number) =>
    Boolean(cues[index]?.text?.trim());

  if (
    cues.every(
      (_, index) =>
        !sourceNeedsTranslation(index) || Boolean(translations[index])
    )
  ) {
    const complete = build(translations);
    const completeProvider = provider ?? settings.provider;
    onProgress?.(complete, completeProvider);
    return { cues: complete, provider: completeProvider, untranslated: 0 };
  }

  const saveCueCache = async (
    values: string[],
    actualProvider: ProviderId
  ) => {
    const payload = { cues: build(values), provider: actualProvider };
    const targets = autoMode
      ? [
          cueCacheKeyForProvider(
            videoId,
            trackKey,
            from,
            to,
            settings,
            'auto'
          ),
          cueCacheKeyForProvider(
            videoId,
            trackKey,
            from,
            to,
            settings,
            actualProvider
          ),
        ]
      : [
          cueCacheKeyForProvider(
            videoId,
            trackKey,
            from,
            to,
            settings,
            settings.provider
          ),
          cueCacheKeyForProvider(
            videoId,
            trackKey,
            from,
            to,
            settings,
            actualProvider
          ),
        ];
    await Promise.all(
      Array.from(new Set(targets)).map((key) => saveCached(key, payload))
    );
  };

  if (provider) {
    // A partially cached translation should be visible before the first
    // network batch returns, instead of showing 0/N until then.
    onProgress?.(build(translations), provider);
  }

  const ranges = cueBatchRanges(cues.length, TRANSLATE_BATCH_SIZE);
  const completedBatches = new Set<number>();
  ranges.forEach((range, index) => {
    let complete = true;
    for (let cueIndex = range.start; cueIndex < range.end; cueIndex += 1) {
      if (sourceNeedsTranslation(cueIndex) && !translations[cueIndex]) {
        complete = false;
        break;
      }
    }
    if (complete) completedBatches.add(index);
  });
  const activeBatches = new Set<number>();
  /**
   * A provider may return fewer items or an empty string for one line. Retry
   * that batch once and then stop so it neither stays blank forever nor loops
   * indefinitely on a persistently bad response.
   */
  const batchAttempts = new Map<number, number>();
  const MAX_BATCH_ATTEMPTS = 2;

  // Cache writes are serialized: concurrent batches finish out of order, and
  // every write replaces the whole video snapshot. Without this queue an older
  // snapshot could land after a newer one and erase freshly translated lines.
  let cacheWrite: Promise<void> = Promise.resolve();
  const queueCacheSave = (actualProvider: ProviderId) => {
    const snapshot = translations.slice();
    cacheWrite = cacheWrite
      .catch(() => {})
      .then(() => saveCueCache(snapshot, actualProvider))
      .catch(() => {
        // A cache write failure must not throw away subtitles already shown.
      });
    return cacheWrite;
  };

  const translateBatch = async (batchIndex: number) => {
    batchAttempts.set(batchIndex, (batchAttempts.get(batchIndex) ?? 0) + 1);
    const range = ranges[batchIndex];
    const missing: number[] = [];
    for (let cueIndex = range.start; cueIndex < range.end; cueIndex += 1) {
      if (sourceNeedsTranslation(cueIndex) && !translations[cueIndex]) {
        missing.push(cueIndex);
      }
    }
    if (!missing.length) {
      completedBatches.add(batchIndex);
      return;
    }

    const result = await translateTexts(
      missing.map((cueIndex) => cues[cueIndex].text),
      options
    );
    if (options.shouldStop?.()) return;

    // Results are always merged by the original cue index, never by request
    // order, so re-prioritized batches cannot scramble the subtitle list.
    missing.forEach((cueIndex, offset) => {
      const value = result.texts[offset];
      if (typeof value === 'string' && value.trim()) {
        translations[cueIndex] = value;
      }
    });
    provider = result.provider;

    let covered = true;
    for (let cueIndex = range.start; cueIndex < range.end; cueIndex += 1) {
      if (sourceNeedsTranslation(cueIndex) && !translations[cueIndex]) {
        covered = false;
        break;
      }
    }
    if (covered) completedBatches.add(batchIndex);

    onProgress?.(build(translations), result.provider);
    void queueCacheSave(result.provider);
  };

  let failedError: unknown = null;
  let retryBudget = 1;
  const worker = async () => {
    while (!failedError && !options.shouldStop?.()) {
      // Re-read the playback position before each pick. A seek therefore
      // reprioritizes every batch that has not started yet; in-flight requests
      // are left alone, which wastes at most TRANSLATE_CONCURRENCY batches.
      const batchIndex = pickNextCueBatch(
        ranges,
        cueAnchorIndex(cues, options),
        (index) =>
          !completedBatches.has(index) &&
          (batchAttempts.get(index) ?? 0) < MAX_BATCH_ATTEMPTS &&
          !activeBatches.has(index)
      );
      if (batchIndex < 0) return;

      activeBatches.add(batchIndex);
      try {
        await translateBatch(batchIndex);
      } catch (error) {
        if (
          retryBudget > 0 &&
          retryableBatchError(error) &&
          !options.shouldStop?.()
        ) {
          retryBudget -= 1;
          await wait(TRANSLATE_RETRY_DELAY_MS, options.shouldStop);
          continue;
        }
        failedError ??= error;
      } finally {
        activeBatches.delete(batchIndex);
      }
    }
  };

  await Promise.all(
    Array.from({ length: TRANSLATE_CONCURRENCY }, () => worker())
  );
  await cacheWrite;

  if (failedError && !options.shouldStop?.()) throw failedError;

  const complete = build(translations);
  const finalProvider = provider ?? settings.provider;
  onProgress?.(complete, finalProvider);
  // Lines a provider kept failing on stay in the source language. Report the
  // count so a partial result is not mistaken for a fully translated one.
  const untranslated = cues.reduce(
    (count, _cue, index) =>
      count + (sourceNeedsTranslation(index) && !translations[index] ? 1 : 0),
    0
  );
  if (untranslated > 0) {
    console.warn(
      `[translate] ${untranslated}/${cues.length} 行未能翻译，已保留原文`
    );
  }
  return { cues: complete, provider: finalProvider, untranslated };
}

export async function translateTitles(
  titles: string[],
  options: TranslateOptions = {}
): Promise<string[]> {
  await ensureTitleCache();
  const settings = getSettings();
  const to = options.to ?? settings.targetLang;
  const missing: {
    index: number;
    text: string;
    key: string;
    resolve: (value: string) => void;
    reject: (error: Error) => void;
  }[] = [];
  const waiters: { index: number; promise: Promise<string> }[] = [];
  const newPromises = new Map<string, Promise<string>>();
  const output = new Array<string>(titles.length);

  titles.forEach((text, index) => {
    const key = titleCacheKey(hashString(text), to, settings);
    const hit = memoryTitles.get(key) ?? titleCache[key];
    if (hit) {
      output[index] = hit;
      return;
    }
    const inflight = titleInflight.get(key) ?? newPromises.get(key);
    if (inflight) {
      waiters.push({ index, promise: inflight });
      return;
    }
    let resolvePromise!: (value: string) => void;
    let rejectPromise!: (error: Error) => void;
    const promise = new Promise<string>((resolve, reject) => {
      resolvePromise = resolve;
      rejectPromise = reject;
    });
    // A concurrent owner may fail before this waiter awaits it.
    void promise.catch(() => {});
    titleInflight.set(key, promise);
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
    try {
      const result = await translateTexts(
        missing.map((item) => item.text),
        options
      );
      missing.forEach((item, index) => {
        const translated = result.texts[index] ?? item.text;
        output[item.index] = translated;
        memoryTitles.set(item.key, translated);
        titleCache[item.key] = translated;
        titleCacheRemovedKeys.delete(item.key);
        titleCacheDirtyKeys.add(item.key);
        titleInflight.delete(item.key);
        item.resolve(translated);
      });
      trimTitleCache();
      scheduleTitleCacheSave();
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      missing.forEach((item) => {
        titleInflight.delete(item.key);
        item.reject(failure);
      });
      throw failure;
    }
  }

  if (waiters.length) {
    const values = await Promise.all(waiters.map((waiter) => waiter.promise));
    waiters.forEach((waiter, index) => {
      output[waiter.index] = values[index];
    });
  }
  return output;
}

export async function testTranslation(provider: ProviderId): Promise<string> {
  const settings = getSettings();
  const texts = await translateWithProvider(
    provider,
    ['Hello, this is a subtitle translation test.'],
    'en',
    settings.targetLang,
    undefined,
    resolveRequestTimeoutMs(settings)
  );
  return texts[0] ?? '';
}

export function providerDisplayName(provider: ProviderId): string {
  switch (provider) {
    case 'microsoft':
      return tr('微软翻译');
    case 'system':
      return tr('系统内置');
    case 'google':
      return tr('谷歌翻译');
    case 'google2':
      return tr('Google 备用');
    case 'deepseek':
      return 'DeepSeek';
    case 'siliconflow':
      return 'SiliconFlow';
    case 'openrouter':
      return 'OpenRouter';
    case 'openai':
      return tr('OpenAI 兼容');
    default:
      return tr('自动');
  }
}
