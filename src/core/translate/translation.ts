import {
  AppError,
  ok,
  systemClock,
  type Clock,
  type HttpClient,
  type KeyValueStore,
  type Logger,
  type Result,
  type SecretsService,
} from '../foundation';
import type { ProviderId } from '../settings';
import {
  createTranslationCache,
  createTitleCache,
  cueCacheKeyForProvider,
  pickBestCueCache,
  titleCacheKey,
  type CueCachePayload,
  type TitleCache,
  type TranslationCache,
} from './cache';
import {
  CUE_CACHE_TTL_MS,
  CUE_LIST_BATCH_SIZE,
  SERVICE_TITLE_CACHE_PREFIX,
  TRANSLATE_CONCURRENCY,
  TRANSLATE_RETRY_DELAY_MS,
  resolveRequestTimeoutMs,
} from './constants';
import { createEngineRegistry, type EngineRegistry } from './engines';
import type { EngineDeps, SystemTranslateBridge } from './engines/shared';
import { providerLabel } from './engines/shared';
import { isRetryableBatchError, toTranslationError } from './errors';
import { hashString } from './hash';
import {
  createFallbackNotices,
  planProviderAttempts,
  type FallbackNotices,
  type ProviderFallbackNotice,
} from './health';
import { createProviderGate, type ProviderGate } from './providerGate';
import { autoCacheProviders, buildProviderChain, isPaidFallbackProvider } from './routing';
import { createAiSegmentationService, type AiSegmentationService } from './segmentation';
import {
  createTranslationSession,
  cueBatchRanges,
  findCueIndexAt,
  pickNextCueBatch,
  type TranslationSession,
  type TranslationSessionOptions,
} from './session/index';
import type {
  ConcreteProviderId,
  Cue,
  RawCue,
  TranslateOptions,
  TranslatedBatch,
  TranslationEngine,
  TranslationSettings,
} from './types';

export type CueTranslationProgress = (cues: Cue[], provider: ProviderId) => void;

export type CueListResult = {
  cues: Cue[];
  provider: ProviderId;
  untranslated: number;
};

export type TranslationServiceDeps = {
  http: HttpClient;
  kv: KeyValueStore;
  secrets: SecretsService;
  getSettings: () => TranslationSettings;
  clock?: Clock;
  logger?: Logger;
  systemBridge?: SystemTranslateBridge;
  google2ApiKey?: string;
  engines?: Partial<Record<ConcreteProviderId, TranslationEngine>>;
  gate?: ProviderGate;
  cache?: TranslationCache;
  titleCache?: TitleCache;
};

export type TranslationService = {
  readonly gate: ProviderGate;
  readonly cache: TranslationCache;
  readonly titleCache: TitleCache;
  readonly fallbackNotices: FallbackNotices;
  readonly segmentation: AiSegmentationService;
  translateTexts(
    texts: string[],
    options?: TranslateOptions,
  ): Promise<Result<TranslatedBatch, AppError>>;
  translateOne(text: string, options?: TranslateOptions): Promise<Result<string, AppError>>;
  translateWithProvider(
    provider: ProviderId,
    texts: string[],
    options?: TranslateOptions,
  ): Promise<Result<TranslatedBatch, AppError>>;
  translateCueList(
    videoId: string,
    cues: RawCue[],
    trackKey: string,
    options?: TranslateOptions,
    onProgress?: CueTranslationProgress,
  ): Promise<Result<CueListResult, AppError>>;
  translateCues(options: TranslationSessionOptions): TranslationSession;
  translateTitles(
    titles: string[],
    options?: TranslateOptions,
  ): Promise<Result<string[], AppError>>;
  testTranslation(provider: ProviderId): Promise<Result<string, AppError>>;
  flushTitleCacheSave(): Promise<void>;
  resetTranslationCacheMemory(): void;
  providerDisplayName(provider: ProviderId): string;
  consumeFallbackNotice(now?: number): ProviderFallbackNotice | null;
};

function cancelledError(): AppError {
  return AppError.cancelled('Translation stopped', { code: 'ABORTED' });
}

function isStopped(options: TranslateOptions): boolean {
  return options.shouldStop?.() === true || options.signal?.aborted === true;
}

function wait(clock: Clock, ms: number, shouldStop?: () => boolean): Promise<void> {
  return new Promise<void>((resolve) => {
    const startedAt = clock.now();
    const tick = () => {
      if (shouldStop?.() || clock.now() - startedAt >= ms) {
        resolve();
        return;
      }
      clock.setTimeout(tick, Math.min(50, ms));
    };
    tick();
  });
}

export function createTranslationService(deps: TranslationServiceDeps): TranslationService {
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger;
  const gate = deps.gate ?? createProviderGate({ clock, logger });
  const cache = deps.cache ?? createTranslationCache({ kv: deps.kv, clock, logger });
  const titleCache =
    deps.titleCache ??
    createTitleCache({ kv: deps.kv, clock, logger, prefix: SERVICE_TITLE_CACHE_PREFIX });
  const fallbackNotices = createFallbackNotices({ clock });

  const engineDeps: EngineDeps = {
    http: deps.http,
    gate,
    secrets: deps.secrets,
    getSettings: deps.getSettings,
    clock,
    logger,
    google2ApiKey: deps.google2ApiKey,
    systemBridge: deps.systemBridge,
  };
  const engines: EngineRegistry = {
    ...createEngineRegistry(engineDeps),
    ...(deps.engines ?? {}),
  };
  const segmentation = createAiSegmentationService({
    ...engineDeps,
    kv: deps.kv,
    cache,
  });

  const translateWithProvider = async (
    provider: ProviderId,
    texts: string[],
    options: TranslateOptions = {},
  ): Promise<Result<TranslatedBatch, AppError>> => {
    if (provider === 'auto') return translateTexts(texts, options);
    const engine = engines[provider as ConcreteProviderId];
    if (!engine) {
      return {
        ok: false,
        error: AppError.unknown(`Unknown translation engine: ${provider}`, {
          code: 'UNKNOWN_ENGINE',
        }),
      };
    }
    const result = await engine.translate(texts, options);
    if (!result.ok) return result;
    return ok({ texts: result.value, provider });
  };

  const translateTexts = async (
    texts: string[],
    options: TranslateOptions = {},
  ): Promise<Result<TranslatedBatch, AppError>> => {
    const settings = deps.getSettings();
    const from = options.from ?? settings.sourceLang;
    const to = options.to ?? settings.targetLang;
    const tryList = buildProviderChain(settings);

    if (isStopped(options)) return { ok: false, error: cancelledError() };

    // If every candidate is cooling down, wait for the earliest one; otherwise
    // skip cooling engines and move on instead of queueing behind a cooldown.
    const plan = planProviderAttempts(tryList, {
      isCooling: (provider) => gate.isCoolingDown(provider),
      cooldownRemainingMs: (provider) => gate.cooldownRemainingMs(provider),
    });
    if (plan.waitMs > 0) {
      await wait(clock, plan.waitMs, options.shouldStop);
      if (isStopped(options)) return { ok: false, error: cancelledError() };
    }

    let lastError: AppError | null = null;
    let paidFallbackConfirmed = settings.paidFallbackConfirmed === true;
    let coolingSkipped: ProviderId | null = null;
    let failedProvider: ProviderId | null = null;
    for (const { provider } of plan.attempts) {
      if (isStopped(options)) return { ok: false, error: cancelledError() };
      if (gate.isCoolingDown(provider)) {
        coolingSkipped ??= provider;
        lastError ??= AppError.network(`Translation engine ${provider} is cooling down`, {
          code: 'COOLING_DOWN',
          retryable: true,
        });
        continue;
      }
      if (
        !paidFallbackConfirmed &&
        isPaidFallbackProvider(settings, provider) &&
        options.confirmPaidFallback
      ) {
        const confirmed = await options.confirmPaidFallback(provider);
        if (isStopped(options)) return { ok: false, error: cancelledError() };
        if (!confirmed) {
          return {
            ok: false,
            error: AppError.cancelled('Paid fallback cancelled', {
              code: 'PAID_FALLBACK_CANCELLED',
            }),
          };
        }
        paidFallbackConfirmed = true;
      }
      const result = await translateWithProvider(provider, texts, { ...options, from, to });
      if (result.ok) {
        const degradedFrom =
          coolingSkipped ?? (failedProvider && failedProvider !== provider ? failedProvider : null);
        if (degradedFrom) {
          fallbackNotices.record(degradedFrom, provider, coolingSkipped ? 'cooling' : 'failed');
        }
        return result;
      }
      // A missing API key is a configuration gap, not an engine failure: skip
      // to the next candidate without marking this one as failed.
      if (result.error.code === 'MISSING_API_KEY') continue;
      failedProvider ??= provider;
      lastError = result.error;
    }
    return {
      ok: false,
      error:
        lastError ??
        AppError.unknown('All translation engines are unavailable', {
          code: 'NO_ENGINE',
        }),
    };
  };

  const translateOne = async (
    text: string,
    options: TranslateOptions = {},
  ): Promise<Result<string, AppError>> => {
    const result = await translateTexts([text], options);
    if (!result.ok) return result;
    return ok(result.value.texts[0] ?? text);
  };

  const cueAnchorIndex = (cues: RawCue[], options: TranslateOptions): number => {
    let liveTime: number | undefined;
    try {
      liveTime = options.getAnchorTime?.();
    } catch (error) {
      logger?.debug('anchor time getter failed', { error: String(error) });
      liveTime = undefined;
    }
    const time =
      typeof liveTime === 'number' && Number.isFinite(liveTime) ? liveTime : options.anchorTime;
    if (typeof time !== 'number' || !Number.isFinite(time)) return -1;
    return findCueIndexAt(cues, time);
  };

  const translateCueList = async (
    videoId: string,
    cues: RawCue[],
    trackKey: string,
    options: TranslateOptions = {},
    onProgress?: CueTranslationProgress,
  ): Promise<Result<CueListResult, AppError>> => {
    const settings = deps.getSettings();
    const from = options.from ?? settings.sourceLang;
    const to = options.to ?? settings.targetLang;
    const autoMode = settings.provider === 'auto';
    const cacheProviders: ProviderId[] = autoMode
      ? autoCacheProviders()
      : buildProviderChain(settings);
    const cacheKeys = Array.from(
      new Set(
        cacheProviders.map((provider) =>
          cueCacheKeyForProvider(videoId, trackKey, from, to, settings, provider),
        ),
      ),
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
            { ...settings, openaiProfileId: profile.id },
            'openai',
          ),
        );
      }
    }
    const uniqueCacheKeys = Array.from(new Set(cacheKeys));

    // Auto mode can reuse a complete translation produced earlier by any
    // engine, even one no longer in the current order. Manual mode stays
    // scoped to the engine the user picked.
    const cacheEntries = options.ignoreCache
      ? []
      : await cache.loadEntriesMany<CueCachePayload>(uniqueCacheKeys, CUE_CACHE_TTL_MS);
    const cached = pickBestCueCache(cues, cacheEntries);

    const translations = cached?.translations ?? cues.map(() => '');
    let provider: ProviderId | null = cached?.provider ?? null;

    const build = (values: string[]): Cue[] =>
      cues.map((cue, index) => ({
        ...cue,
        translation: values[index] ?? '',
      }));
    // Empty caption lines do not need a provider request. Asking a model to
    // translate "" is one of the easiest ways to make it return fewer items
    // than requested and trigger a false count mismatch.
    const sourceNeedsTranslation = (index: number): boolean => Boolean(cues[index]?.text?.trim());

    if (cues.every((_, index) => !sourceNeedsTranslation(index) || Boolean(translations[index]))) {
      const complete = build(translations);
      const completeProvider = provider ?? settings.provider;
      onProgress?.(complete, completeProvider);
      return ok({ cues: complete, provider: completeProvider, untranslated: 0 });
    }

    const saveCueCache = async (values: string[], actualProvider: ProviderId): Promise<void> => {
      const payload: CueCachePayload = { cues: build(values), provider: actualProvider };
      const targets = autoMode
        ? [
            cueCacheKeyForProvider(videoId, trackKey, from, to, settings, 'auto'),
            cueCacheKeyForProvider(videoId, trackKey, from, to, settings, actualProvider),
          ]
        : [
            cueCacheKeyForProvider(videoId, trackKey, from, to, settings, settings.provider),
            cueCacheKeyForProvider(videoId, trackKey, from, to, settings, actualProvider),
          ];
      await cache.saveMany(Array.from(new Set(targets)), payload);
    };

    if (provider) {
      // A partially cached translation should be visible before the first
      // network batch returns, instead of showing 0/N until then.
      onProgress?.(build(translations), provider);
    }

    const ranges = cueBatchRanges(cues.length, CUE_LIST_BATCH_SIZE);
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
    const batchAttempts = new Map<number, number>();
    const MAX_BATCH_ATTEMPTS = 2;

    // Cache writes are serialized: concurrent batches finish out of order, and
    // every write replaces the whole video snapshot. Without this queue an
    // older snapshot could land after a newer one and erase fresh lines.
    let cacheWrite: Promise<void> = Promise.resolve();
    const queueCacheSave = (actualProvider: ProviderId): Promise<void> => {
      const snapshot = translations.slice();
      cacheWrite = cacheWrite
        .catch((error: unknown) => {
          logger?.warn('translation cache write chain error', undefined, error);
        })
        .then(() => saveCueCache(snapshot, actualProvider))
        .catch((error: unknown) => {
          // A cache write failure must not throw away subtitles already shown.
          logger?.warn('translation cache write failed', undefined, error);
        });
      return cacheWrite;
    };

    const translateBatch = async (batchIndex: number): Promise<void> => {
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
        options,
      );
      if (!result.ok) throw result.error;
      if (isStopped(options)) return;

      // Results are always merged by the original cue index, never by request
      // order, so re-prioritized batches cannot scramble the subtitle list.
      missing.forEach((cueIndex, offset) => {
        const value = result.value.texts[offset];
        if (typeof value === 'string' && value.trim()) {
          translations[cueIndex] = value;
        }
      });
      provider = result.value.provider;

      let covered = true;
      for (let cueIndex = range.start; cueIndex < range.end; cueIndex += 1) {
        if (sourceNeedsTranslation(cueIndex) && !translations[cueIndex]) {
          covered = false;
          break;
        }
      }
      if (covered) completedBatches.add(batchIndex);

      onProgress?.(build(translations), result.value.provider);
      void queueCacheSave(result.value.provider);
    };

    let failedError: AppError | null = null;
    let retryBudget = 1;
    const worker = async (): Promise<void> => {
      while (!failedError && !isStopped(options)) {
        // Re-read the playback position before each pick. A seek therefore
        // reprioritizes every batch that has not started yet; in-flight
        // requests are left alone.
        const batchIndex = pickNextCueBatch(
          ranges,
          cueAnchorIndex(cues, options),
          (index) =>
            !completedBatches.has(index) &&
            (batchAttempts.get(index) ?? 0) < MAX_BATCH_ATTEMPTS &&
            !activeBatches.has(index),
        );
        if (batchIndex < 0) return;

        activeBatches.add(batchIndex);
        try {
          await translateBatch(batchIndex);
        } catch (error) {
          const appError = toTranslationError(error);
          if (retryBudget > 0 && isRetryableBatchError(appError) && !isStopped(options)) {
            retryBudget -= 1;
            await wait(clock, TRANSLATE_RETRY_DELAY_MS, options.shouldStop);
            continue;
          }
          failedError ??= appError;
        } finally {
          activeBatches.delete(batchIndex);
        }
      }
    };

    await Promise.all(Array.from({ length: TRANSLATE_CONCURRENCY }, () => worker()));
    await cacheWrite;

    if (failedError && !isStopped(options)) return { ok: false, error: failedError };

    const complete = build(translations);
    const finalProvider = provider ?? settings.provider;
    onProgress?.(complete, finalProvider);
    // Lines a provider kept failing on stay in the source language. Report the
    // count so a partial result is not mistaken for a fully translated one.
    const untranslated = cues.reduce(
      (count, _cue, index) =>
        count + (sourceNeedsTranslation(index) && !translations[index] ? 1 : 0),
      0,
    );
    if (untranslated > 0) {
      logger?.warn('translation incomplete', { untranslated, total: cues.length });
    }
    return ok({ cues: complete, provider: finalProvider, untranslated });
  };

  const titleInflight = new Map<string, Promise<string>>();

  const translateTitles = async (
    titles: string[],
    options: TranslateOptions = {},
  ): Promise<Result<string[], AppError>> => {
    await titleCache.ensureLoaded();
    const settings = deps.getSettings();
    const to = options.to ?? settings.targetLang;
    const missing: {
      index: number;
      text: string;
      key: string;
      resolve: (value: string) => void;
      reject: (error: AppError) => void;
    }[] = [];
    const waiters: { index: number; promise: Promise<string> }[] = [];
    const newPromises = new Map<string, Promise<string>>();
    const output = new Array<string>(titles.length);

    titles.forEach((text, index) => {
      const key = titleCacheKey(hashString(text), to, settings);
      const hit = titleCache.get(key);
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
      let rejectPromise!: (error: AppError) => void;
      const promise = new Promise<string>((resolve, reject) => {
        resolvePromise = resolve;
        rejectPromise = reject;
      });
      // A concurrent owner may fail before this waiter awaits it.
      void promise.catch((error: unknown) => {
        logger?.debug('title translation waiter suppressed', { error: String(error) });
      });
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
      const result = await translateTexts(
        missing.map((item) => item.text),
        options,
      );
      if (!result.ok) {
        const failure = result.error;
        missing.forEach((item) => {
          titleInflight.delete(item.key);
          item.reject(failure);
        });
        if (waiters.length) {
          await Promise.allSettled(waiters.map((waiter) => waiter.promise));
        }
        return { ok: false, error: failure };
      }
      missing.forEach((item, index) => {
        const translated = result.value.texts[index] ?? item.text;
        output[item.index] = translated;
        titleCache.set(item.key, translated);
        titleInflight.delete(item.key);
        item.resolve(translated);
      });
    }

    if (waiters.length) {
      const values = await Promise.all(waiters.map((waiter) => waiter.promise));
      waiters.forEach((waiter, index) => {
        output[waiter.index] = values[index];
      });
    }
    return ok(output);
  };

  const translateCues = (options: TranslationSessionOptions): TranslationSession =>
    createTranslationSession(options, {
      settings: deps.getSettings(),
      translateTexts,
      translateWithProvider,
      cache,
      autoCacheProviders,
      buildProviderChain,
      cacheKeyForProvider: cueCacheKeyForProvider,
      clock,
      logger,
    });

  return {
    gate,
    cache,
    titleCache,
    fallbackNotices,
    segmentation,
    translateTexts,
    translateOne,
    translateWithProvider,
    translateCueList,
    translateCues,
    translateTitles,
    async testTranslation(provider) {
      const settings = deps.getSettings();
      const result = await translateWithProvider(
        provider,
        ['Hello, this is a subtitle translation test.'],
        {
          from: 'en',
          to: settings.targetLang,
          timeoutMs: resolveRequestTimeoutMs(settings),
        },
      );
      if (!result.ok) return result;
      return ok(result.value.texts[0] ?? '');
    },
    flushTitleCacheSave() {
      return titleCache.flush();
    },
    resetTranslationCacheMemory() {
      titleCache.reset();
      titleInflight.clear();
    },
    providerDisplayName(provider) {
      return providerLabel(provider);
    },
    consumeFallbackNotice(now) {
      return fallbackNotices.consume(now);
    },
  };
}

/** Session facade: `translateCues(session)` bound to a translation service. */
export function translateCues(
  service: TranslationService,
  options: TranslationSessionOptions,
): TranslationSession {
  return service.translateCues(options);
}

export * from './types';
export * from './constants';
export * from './errors';
export * from './routing';
export * from './engineDragLayout';
export * from './openaiEndpoints';
export * from './systemLanguage';
export * from './apiKeys';
export * from './providerGate';
export * from './health';
export * from './cache';
export * from './engines';
export * from './session/index';
export * from './aiCompletion';
export * from './segmentation';
export { hashString } from './hash';
