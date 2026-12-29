import {
  systemClock,
  type AppError,
  type Clock,
  type Logger,
  type Result,
  type TimerHandle,
} from '../../foundation';
import type { ProviderId } from '../../settings';
import { pickBestCueCache, type CueCachePayload } from '../cache/cacheSelection';
import type { TranslationCache } from '../cache/cache';
import {
  ANCHOR_THROTTLE_MS,
  AUTO_COMPLETE_CONCURRENCY,
  AUTO_COMPLETE_COVERAGE,
  CACHE_WRITE_THROTTLE_MS,
  CUE_CACHE_TTL_MS,
  CUE_MISS_COOLDOWN_MS,
  CUE_MISS_THRESHOLD,
  PROGRESS_THROTTLE_MS,
  TRANSLATE_CONCURRENCY,
  TRANSLATE_RETRY_DELAY_MS,
  WINDOW_REFILL_AHEAD_SEC,
  batchSizeForProvider,
} from '../constants';
import { isRetryableBatchError, toTranslationError } from '../errors';
import type { Cue, RawCue, TranslateOptions, TranslatedBatch, TranslationSettings } from '../types';
import {
  collectPendingCueIndices,
  planBackgroundTask,
  planForegroundTasks,
  shouldStartAutoFill,
  translationCoverage,
  type CueTranslationTask,
} from './batching';
import { findCueIndexAt } from './cueIndex';
import {
  createQuickSwitchController,
  type QuickSwitchController,
  type QuickSwitchOptions,
  type QuickSwitchSnapshot,
} from './quickSwitch';
import {
  computeWindow,
  extendWindow,
  isAnchorOutsideWindow,
  isSeekJump,
  needsWindowRefill,
  videoEndSeconds,
  type CueWindow,
} from './window';

export type TranslationPhase = 'idle' | 'window' | 'auto-fill' | 'done';

export type SubtitleProgress = {
  cues: Cue[];
  provider: ProviderId;
  phase: TranslationPhase;
  /** Only the foreground window keeps the player's "translating" state. */
  pending: boolean;
  translated: number;
  total: number;
  quickSwitch?: QuickSwitchSnapshot;
};

export type PlaybackState = {
  playing: boolean;
  foreground: boolean;
  ad: boolean;
  seeking: boolean;
};

export type TranslationSessionOptions = {
  videoId: string;
  cues: RawCue[];
  trackKey: string;
  contextTitle?: string;
  from?: string;
  to?: string;
  ignoreCache?: boolean;
  initialAnchorTime?: number;
  durationSeconds?: number;
  onProgress?: (progress: SubtitleProgress) => void;
  onError?: (error: AppError, scope: 'window' | 'auto-fill') => void;
  confirmPaidFallback?: (provider: ProviderId) => Promise<boolean>;
  quickSwitch?: QuickSwitchOptions;
};

export type TranslationSession = {
  start(): void;
  /** Playback position; internally throttled, safe to call on every tick. */
  setAnchor(time: number): void;
  setPlaybackState(state: PlaybackState): void;
  /** Pause, background, unmount: stop new work, flush the cache. */
  stop(): Promise<void>;
  /** Optional manual full-video entry. */
  translateAll(): Promise<void>;
  getProgress(): SubtitleProgress;
};

export type SessionDeps = {
  settings: TranslationSettings;
  translateTexts: (
    texts: string[],
    options: TranslateOptions,
  ) => Promise<Result<TranslatedBatch, AppError>>;
  translateWithProvider?: (
    provider: ProviderId,
    texts: string[],
    options: TranslateOptions,
  ) => Promise<Result<TranslatedBatch, AppError>>;
  cache: TranslationCache;
  autoCacheProviders: () => ProviderId[];
  buildProviderChain: (settings: TranslationSettings) => ProviderId[];
  cacheKeyForProvider: (
    videoId: string,
    trackKey: string,
    from: string,
    to: string,
    settings: TranslationSettings,
    provider: ProviderId,
  ) => string;
  clock?: Clock;
  logger?: Logger;
};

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

type RaceOutcome<T> = { kind: 'result'; result: T } | { kind: 'timeout' };

function raceWithTimeout<T>(
  promise: Promise<T>,
  ms: number,
  clock: Clock,
): Promise<RaceOutcome<T>> {
  return new Promise<RaceOutcome<T>>((resolve) => {
    let settled = false;
    const timer = clock.setTimeout(
      () => {
        if (settled) return;
        settled = true;
        resolve({ kind: 'timeout' });
      },
      Math.max(0, ms),
    );
    promise.then(
      (result) => {
        if (settled) return;
        settled = true;
        clock.clearTimeout(timer);
        resolve({ kind: 'result', result });
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        clock.clearTimeout(timer);
        resolve({ kind: 'result', result: { ok: false, error: toTranslationError(error) } as T });
      },
    );
  });
}

/**
 * A translation session follows the playback position instead of translating
 * the whole video up-front.
 *
 * - The foreground window (15s back / 120s ahead, max 40 lines) is translated
 *   by two workers, current line first.
 * - Above 90% coverage the remaining lines are filled by one background task.
 * - Results are merged by original cue index, so a seek never scrambles order.
 * - Cache keys use the current `cues:v4:...` format; bump the version when the
 *   payload shape changes.
 */
export function createTranslationSession(
  options: TranslationSessionOptions,
  deps: SessionDeps,
): TranslationSession {
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger;
  const settings = deps.settings;
  const from = options.from ?? settings.sourceLang;
  const to = options.to ?? settings.targetLang;
  const autoMode = settings.provider === 'auto';
  const cues = options.cues;
  const duration = videoEndSeconds(cues, options.durationSeconds);

  const translations: string[] = cues.map(() => '');
  const completed = new Set<number>();
  const inFlight = new Set<number>();
  const misses = new Map<number, number>();
  /** Cue index -> timestamp until which it is paused after repeated misses. */
  const missedUntil = new Map<number, number>();

  let cueWindow: CueWindow | null = null;
  let anchorTime =
    typeof options.initialAnchorTime === 'number' && Number.isFinite(options.initialAnchorTime)
      ? Math.max(0, options.initialAnchorTime)
      : 0;
  let playback: PlaybackState = {
    playing: false,
    foreground: true,
    ad: false,
    seeking: false,
  };
  let provider: ProviderId | null = null;
  let started = false;
  let manualAll = false;
  let ready = false;
  let stopped = false;
  let workers = 0;
  let backgroundInFlight = 0;
  let dirty = false;
  let writeTimer: TimerHandle | null = null;
  let emitTimer: TimerHandle | null = null;
  let anchorTimer: TimerHandle | null = null;
  let lastEmitAt = 0;
  let translationsVersion = 0;
  let lastEmittedVersion = -1;
  let lastEmittedMetaKey = '';
  let lastBuiltTranslations: string[] = [];
  let lastBuiltCueElements: Cue[] = [];
  let lastAnchorAt = 0;
  let writeChain: Promise<void> = Promise.resolve();
  let readyWait: Promise<void> = Promise.resolve();
  const idleWaiters: Array<() => void> = [];
  // Internal abort: stop() aborts in-flight engine/HTTP requests so a stopped
  // or switched-away session cannot backfill a new session with stale results.
  const abortController = new AbortController();

  const quickSwitch: QuickSwitchController | null =
    options.quickSwitch && deps.translateWithProvider
      ? createQuickSwitchController(options.quickSwitch, clock)
      : null;

  const currentProvider = (): ProviderId => provider ?? settings.provider;

  const isCueDone = (index: number): boolean => Boolean((translations[index] ?? '').trim());

  const allDone = (): boolean => cues.every((cue, index) => !cue.text?.trim() || isCueDone(index));

  const isCoolingDown = (index: number): boolean => (missedUntil.get(index) ?? 0) > clock.now();

  /**
   * Indices still inside their miss cooldown. Expired entries are cleared here so
   * the cue becomes eligible again once the condition (provider, network,
   * cooldown) has had time to recover.
   */
  const coolingDownIndices = (): Set<number> => {
    const now = clock.now();
    const excluded = new Set<number>();
    for (const [index, until] of missedUntil) {
      if (until > now) excluded.add(index);
      else missedUntil.delete(index);
    }
    return excluded;
  };

  const hasForegroundPending = (): boolean => {
    if (!cueWindow) return false;
    for (let index = cueWindow.startIndex; index <= cueWindow.endIndex; index += 1) {
      if (!cues[index]?.text?.trim()) continue;
      if (isCueDone(index)) continue;
      if (isCoolingDown(index)) continue;
      return true;
    }
    return false;
  };

  const stats = () => translationCoverage(cues, translations);

  const canStartNewTask = (): boolean =>
    !stopped && !manualAll && playback.foreground && !playback.ad && !playback.seeking;

  const canAutoFill = (): boolean =>
    shouldStartAutoFill(
      {
        coverage: stats().coverage,
        foregroundPending: hasForegroundPending(),
        foreground: playback.foreground,
        ad: playback.ad,
        seeking: playback.seeking,
        backgroundInFlight,
        concurrency: AUTO_COMPLETE_CONCURRENCY,
      },
      AUTO_COMPLETE_COVERAGE,
    );

  const currentPhase = (): TranslationPhase => {
    if (!ready) return 'idle';
    if (hasForegroundPending()) return 'window';
    if (allDone()) return 'done';
    if (backgroundInFlight > 0 || canAutoFill()) return 'auto-fill';
    return 'idle';
  };

  const buildProgress = (): SubtitleProgress => {
    const summary = stats();
    // Element-level reference reuse: unchanged subtitle rows keep the same Cue
    // object so downstream memoized rows can skip rendering.
    const nextElements = new Array<Cue>(cues.length);
    const nextValues = new Array<string>(cues.length);
    for (let index = 0; index < cues.length; index += 1) {
      const value = translations[index] ?? '';
      nextValues[index] = value;
      if (index < lastBuiltCueElements.length && lastBuiltTranslations[index] === value) {
        nextElements[index] = lastBuiltCueElements[index];
      } else {
        nextElements[index] = { ...cues[index], translation: value };
      }
    }
    lastBuiltCueElements = nextElements;
    lastBuiltTranslations = nextValues;
    const progress: SubtitleProgress = {
      cues: nextElements,
      provider: currentProvider(),
      phase: currentPhase(),
      pending: hasForegroundPending(),
      translated: summary.translated,
      total: summary.total,
    };
    if (quickSwitch) progress.quickSwitch = quickSwitch.snapshot(clock.now());
    return progress;
  };

  const emitProgress = (force = false): void => {
    if (stopped) return;
    const now = clock.now();
    const remaining = PROGRESS_THROTTLE_MS - (now - lastEmitAt);
    if (!force && remaining > 0) {
      if (emitTimer === null) {
        emitTimer = clock.setTimeout(() => {
          emitTimer = null;
          emitProgress(true);
        }, remaining);
      }
      return;
    }
    if (emitTimer !== null) {
      clock.clearTimeout(emitTimer);
      emitTimer = null;
    }
    lastEmitAt = now;
    const summary = stats();
    const metaKey = [
      ready,
      currentPhase(),
      currentProvider(),
      hasForegroundPending(),
      summary.translated,
      summary.total,
      playback.foreground,
      playback.ad,
      playback.seeking,
      backgroundInFlight,
      quickSwitch ? quickSwitch.snapshot(now).mode : '',
    ].join('|');
    if (lastEmittedVersion === translationsVersion && lastEmittedMetaKey === metaKey) {
      return;
    }
    lastEmittedVersion = translationsVersion;
    lastEmittedMetaKey = metaKey;
    options.onProgress?.(buildProgress());
  };

  const cacheKeyList = (target: ProviderId): string[] => {
    if (autoMode) {
      return [
        deps.cacheKeyForProvider(options.videoId, options.trackKey, from, to, settings, 'auto'),
        deps.cacheKeyForProvider(options.videoId, options.trackKey, from, to, settings, target),
      ];
    }
    // A manual free engine that falls back to a paid engine writes both the
    // "manual choice" key and the "actual engine" key, so reopening the video
    // hits the same translation without paying again.
    return [
      deps.cacheKeyForProvider(
        options.videoId,
        options.trackKey,
        from,
        to,
        settings,
        settings.provider,
      ),
      deps.cacheKeyForProvider(options.videoId, options.trackKey, from, to, settings, target),
    ];
  };

  const loadCacheKeys = (): string[] => {
    const providers: ProviderId[] = autoMode
      ? deps.autoCacheProviders()
      : deps.buildProviderChain(settings);
    const keys = providers.map((item) =>
      deps.cacheKeyForProvider(options.videoId, options.trackKey, from, to, settings, item),
    );
    // Auto mode reuses a translation made with any saved OpenAI-compatible
    // profile, even when another profile is selected now.
    if (autoMode) {
      for (const profile of settings.openaiProfiles) {
        keys.push(
          deps.cacheKeyForProvider(
            options.videoId,
            options.trackKey,
            from,
            to,
            { ...settings, openaiProfileId: profile.id },
            'openai',
          ),
        );
      }
    }
    return Array.from(new Set(keys));
  };

  const loadCache = async (): Promise<void> => {
    if (options.ignoreCache) return;
    const entries = await deps.cache.loadEntriesMany<CueCachePayload>(
      loadCacheKeys(),
      CUE_CACHE_TTL_MS,
    );
    const cached = pickBestCueCache(cues, entries);
    if (!cached) return;
    let appliedAny = false;
    for (let index = 0; index < cues.length; index += 1) {
      const value = cached.translations[index];
      if (!cues[index]?.text?.trim() || !value?.trim()) continue;
      if (translations[index] !== value) {
        translations[index] = value;
        appliedAny = true;
      }
      completed.add(index);
    }
    if (appliedAny) translationsVersion += 1;
    provider = cached.provider;
  };

  const saveSnapshot = async (values: string[], actualProvider: ProviderId): Promise<void> => {
    const payload: CueCachePayload = {
      cues: cues.map((cue, index) => ({
        ...cue,
        translation: values[index] ?? '',
      })),
      provider: actualProvider,
    };
    const targets = Array.from(new Set(cacheKeyList(actualProvider)));
    await deps.cache.saveMany(targets, payload);
  };

  const flush = (): Promise<void> => {
    if (writeTimer !== null) {
      clock.clearTimeout(writeTimer);
      writeTimer = null;
    }
    if (!dirty) return writeChain;
    dirty = false;
    const snapshot = translations.slice();
    const actualProvider = currentProvider();
    writeChain = writeChain
      .catch((error: unknown) => {
        logger?.warn('translation cache flush chain error', undefined, error);
      })
      .then(() => saveSnapshot(snapshot, actualProvider))
      .catch((error: unknown) => {
        // A cache failure only affects the next open; subtitles already shown stay.
        logger?.warn('translation cache flush failed', undefined, error);
      });
    return writeChain;
  };

  const scheduleWrite = (): void => {
    if (writeTimer !== null || stopped) return;
    writeTimer = clock.setTimeout(() => {
      writeTimer = null;
      void flush();
    }, CACHE_WRITE_THROTTLE_MS);
  };

  const recordMiss = (index: number): void => {
    const count = (misses.get(index) ?? 0) + 1;
    misses.set(index, count);
    // Repeated misses pause the cue for a cooldown rather than failing it for
    // the whole session; it becomes eligible again once the cooldown expires.
    if (count >= CUE_MISS_THRESHOLD) {
      missedUntil.set(index, clock.now() + CUE_MISS_COOLDOWN_MS);
    }
  };

  const applyResult = (indices: number[], texts: string[], actualProvider: ProviderId): void => {
    indices.forEach((cueIndex, offset) => {
      const value = texts[offset];
      if (typeof value === 'string' && value.trim()) {
        if (translations[cueIndex] !== value) translationsVersion += 1;
        translations[cueIndex] = value;
        completed.add(cueIndex);
        misses.delete(cueIndex);
        missedUntil.delete(cueIndex);
      } else {
        recordMiss(cueIndex);
      }
    });
    provider = actualProvider;
    dirty = true;
    scheduleWrite();
  };

  const pickForegroundTask = (): CueTranslationTask | null => {
    if (!cueWindow) return null;
    const pending = collectPendingCueIndices(
      cues,
      translations,
      coolingDownIndices(),
      cueWindow.startIndex,
      cueWindow.endIndex,
    );
    if (!pending.length) return null;
    const anchorIndex = findCueIndexAt(cues, anchorTime);
    const batchSize = batchSizeForProvider(currentProvider(), false);
    const tasks = planForegroundTasks(pending, anchorIndex, batchSize);
    for (const task of tasks) {
      const free = task.indices.filter((index) => !inFlight.has(index));
      if (free.length) return { indices: free };
    }
    return null;
  };

  const pickBackgroundTask = (): CueTranslationTask | null => {
    if (!canAutoFill()) return null;
    const excluded = coolingDownIndices();
    inFlight.forEach((index) => excluded.add(index));
    const pending = collectPendingCueIndices(cues, translations, excluded, 0, cues.length - 1);
    if (!pending.length) return null;
    return planBackgroundTask(pending, batchSizeForProvider(currentProvider(), true));
  };

  const baseTranslateOptions = (): TranslateOptions => ({
    from,
    to,
    contextTitle: options.contextTitle,
    shouldStop: () => stopped,
    signal: abortController.signal,
    confirmPaidFallback: options.confirmPaidFallback,
  });

  const withRetry = async (
    call: () => Promise<Result<TranslatedBatch, AppError>>,
  ): Promise<TranslatedBatch> => {
    const first = await call();
    if (first.ok) return first.value;
    if (stopped || !isRetryableBatchError(first.error)) throw first.error;
    await wait(clock, TRANSLATE_RETRY_DELAY_MS, () => stopped);
    if (stopped) throw first.error;
    const second = await call();
    if (second.ok) return second.value;
    throw second.error;
  };

  const executeBatch = async (indices: number[], texts: string[]): Promise<TranslatedBatch> => {
    const translateWithProvider = deps.translateWithProvider;
    if (!quickSwitch || !translateWithProvider) {
      return withRetry(() => deps.translateTexts(texts, baseTranslateOptions()));
    }
    const qs = quickSwitch;
    if (qs.shouldTryPrimary(clock.now())) {
      const primaryPromise = translateWithProvider(
        qs.primaryProvider,
        texts,
        baseTranslateOptions(),
      );
      const raced = await raceWithTimeout(primaryPromise, qs.googleWaitMs, clock);
      if (raced.kind === 'result') {
        if (raced.result.ok) {
          qs.onPrimarySuccess(clock.now());
          return raced.result.value;
        }
        qs.onPrimaryFailure(clock.now(), raced.result.error.kind);
        logger?.warn(
          'quick-switch primary failed',
          { provider: qs.primaryProvider, code: raced.result.error.code },
          raced.result.error,
        );
      } else {
        qs.onPrimaryTimeout(clock.now());
        // The original request keeps running; when it finally answers, switch
        // back to the primary and overwrite the fallback lines.
        void primaryPromise.then((late) => {
          // Guard against a stale primary answer after stop/switch: the session
          // is stopped or its abort signal is already settled.
          if (stopped || abortController.signal.aborted) return;
          if (late.ok) {
            qs.onPrimarySuccess(clock.now());
            applyResult(indices, late.value.texts, late.value.provider);
            emitProgress(true);
            void flush();
          } else {
            logger?.debug('quick-switch primary late failure', {
              provider: qs.primaryProvider,
              code: late.error.code,
            });
          }
        });
      }
    }
    return withRetry(() =>
      translateWithProvider(qs.fallbackProvider, texts, baseTranslateOptions()),
    );
  };

  const runTask = async (task: CueTranslationTask, background: boolean): Promise<void> => {
    const indices = task.indices.filter(
      (index) => !completed.has(index) && !inFlight.has(index) && !isCoolingDown(index),
    );
    if (!indices.length) return;
    indices.forEach((index) => inFlight.add(index));
    if (background) backgroundInFlight += 1;
    const wasPending = hasForegroundPending();

    try {
      const texts = indices.map((index) => cues[index].text);
      const result = await executeBatch(indices, texts);
      // stop() only stops scheduling; an already-sent request still counts as a
      // paid result, so it is written back to memory and cache, skipping only
      // progress callbacks / pump / retry.
      applyResult(indices, result.texts, result.provider);
      if (stopped) {
        await flush();
        return;
      }
      emitProgress(hasForegroundPending() !== wasPending);
    } catch (error) {
      if (stopped) return;
      indices.forEach((index) => recordMiss(index));
      options.onError?.(toTranslationError(error), background ? 'auto-fill' : 'window');
      emitProgress(true);
    } finally {
      indices.forEach((index) => inFlight.delete(index));
      if (background) backgroundInFlight -= 1;
      if (!stopped) {
        // A finished foreground window is a natural checkpoint: flush here, but
        // do not defeat the throttle on every background batch.
        if ((wasPending && !hasForegroundPending()) || allDone()) void flush();
        queueMicrotask(pump);
      }
    }
  };

  const startWorker = (): void => {
    workers += 1;
    void (async () => {
      try {
        while (!stopped) {
          if (!canStartNewTask()) break;
          const foreground = pickForegroundTask();
          if (foreground) {
            await runTask(foreground, false);
            continue;
          }
          const background = pickBackgroundTask();
          if (background) {
            await runTask(background, true);
            continue;
          }
          break;
        }
      } finally {
        workers -= 1;
        if (workers === 0) idleWaiters.splice(0).forEach((resolve) => resolve());
        if (!stopped) queueMicrotask(pump);
      }
    })();
  };

  function pump(): void {
    if (stopped || !ready) return;
    if (!canStartNewTask()) return;
    while (workers < TRANSLATE_CONCURRENCY) {
      const hasWork = Boolean(pickForegroundTask() ?? pickBackgroundTask());
      if (!hasWork) return;
      startWorker();
    }
  }

  const applyWindow = (): void => {
    const next = computeWindow(cues, anchorTime, duration);
    if (!next) return;
    if (!cueWindow) {
      cueWindow = next;
      return;
    }
    if (isSeekJump(cueWindow, anchorTime)) {
      // Old in-flight requests finish and merge by cue index; the new window
      // is picked first by the other worker.
      cueWindow = next;
      return;
    }
    if (isAnchorOutsideWindow(cueWindow, anchorTime)) {
      cueWindow = next;
      return;
    }
    // The window is capped by cue count, so for dense captions the index range
    // can end long before its nominal `endTime`. When playback passes the last
    // translated cue, rebuild around the anchor instead of sitting on a window
    // that no longer contains the current line.
    const anchorIndex = findCueIndexAt(cues, anchorTime);
    if (
      anchorIndex >= 0 &&
      (anchorIndex < cueWindow.startIndex || anchorIndex > cueWindow.endIndex)
    ) {
      cueWindow = next;
      return;
    }
    if (
      needsWindowRefill(cueWindow, anchorTime, duration) &&
      anchorTime + WINDOW_REFILL_AHEAD_SEC > cueWindow.endTime
    ) {
      cueWindow = extendWindow(cueWindow, cues, anchorTime, duration);
    }
  };

  const applyAnchorNow = (): void => {
    lastAnchorAt = clock.now();
    if (stopped || !ready) return;
    applyWindow();
    emitProgress(false);
    pump();
  };

  const setAnchor = (time: number): void => {
    if (stopped || !Number.isFinite(time)) return;
    anchorTime = Math.max(0, time);
    const now = clock.now();
    const remaining = ANCHOR_THROTTLE_MS - (now - lastAnchorAt);
    if (remaining <= 0) {
      applyAnchorNow();
      return;
    }
    if (anchorTimer === null) {
      anchorTimer = clock.setTimeout(() => {
        anchorTimer = null;
        applyAnchorNow();
      }, remaining);
    }
  };

  const setPlaybackState = (next: PlaybackState): void => {
    if (stopped) return;
    const previous = playback;
    playback = {
      playing: Boolean(next.playing),
      foreground: Boolean(next.foreground),
      ad: Boolean(next.ad),
      seeking: Boolean(next.seeking),
    };
    if ((previous.playing && !playback.playing) || !playback.foreground) {
      void flush();
    }
    if (
      previous.foreground !== playback.foreground ||
      previous.ad !== playback.ad ||
      previous.seeking !== playback.seeking
    ) {
      emitProgress(true);
    }
    pump();
  };

  const waitForIdle = (): Promise<void> => {
    if (workers <= 0) return Promise.resolve();
    return new Promise<void>((resolve) => idleWaiters.push(resolve));
  };

  const start = (): void => {
    if (started || stopped) return;
    started = true;
    readyWait = loadCache()
      .catch((error: unknown) => {
        logger?.warn('translation session cache load failed', undefined, error);
      })
      .then(() => {
        if (stopped) return;
        ready = true;
        if (!cueWindow) cueWindow = computeWindow(cues, anchorTime, duration);
        emitProgress(true);
        if (allDone()) {
          void flush();
          return;
        }
        pump();
      });
    void readyWait;
  };

  const stop = async (): Promise<void> => {
    if (stopped) return flush();
    stopped = true;
    abortController.abort();
    if (writeTimer !== null) {
      clock.clearTimeout(writeTimer);
      writeTimer = null;
    }
    if (emitTimer !== null) {
      clock.clearTimeout(emitTimer);
      emitTimer = null;
    }
    if (anchorTimer !== null) {
      clock.clearTimeout(anchorTimer);
      anchorTimer = null;
    }
    await Promise.race([waitForIdle(), wait(clock, TRANSLATE_RETRY_DELAY_MS)]);
    await flush();
  };

  const translateAll = async (): Promise<void> => {
    if (stopped || manualAll) return;
    if (!started) start();
    await readyWait;
    if (stopped) return;
    manualAll = true;
    try {
      // Let any foreground/background request already in flight finish before
      // taking over sequentially, so no cue is skipped or written twice.
      await waitForIdle();
      if (stopped) return;
      // Manual full-video export gets a fresh retry for lines that previously
      // missed in background/window work.
      misses.clear();
      missedUntil.clear();
      emitProgress(true);
      const excludedForAll = (): Set<number> => {
        const excluded = coolingDownIndices();
        inFlight.forEach((index) => excluded.add(index));
        return excluded;
      };
      const pending = collectPendingCueIndices(
        cues,
        translations,
        excludedForAll(),
        0,
        cues.length - 1,
      );
      if (!pending.length) {
        await flush();
        return;
      }
      while (!stopped) {
        const batch = collectPendingCueIndices(
          cues,
          translations,
          excludedForAll(),
          0,
          cues.length - 1,
        );
        if (!batch.length) break;
        await runTask(
          { indices: batch.slice(0, batchSizeForProvider(currentProvider(), true)) },
          true,
        );
      }
      await flush();
    } finally {
      manualAll = false;
      if (!stopped) pump();
    }
  };

  return {
    start,
    setAnchor,
    setPlaybackState,
    stop,
    translateAll,
    getProgress: () => buildProgress(),
  };
}
