import type { ProviderId } from '../settings';
import type { AiProviderId } from './types';

/** Translations are kept much longer than source captions in practice. */
export const CUE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Playback window: a little look-back for quick rewinds, a lot of look-ahead. */
export const WINDOW_BEFORE_SEC = 15;
export const WINDOW_AHEAD_SEC = 120;
/** Extend the window when the remaining look-ahead drops under this value. */
export const WINDOW_REFILL_AHEAD_SEC = 30;
/** Cap per window so dense auto-captions cannot flood a single pass. */
export const WINDOW_MAX_CUES = 40;
/** A playback jump bigger than this rebuilds the window instead of extending it. */
export const SEEK_JUMP_SEC = 10;

/**
 * Provider endpoints have hard batch maxima (Google2 / Microsoft = 12 items,
 * AI = 18 items / 1600 chars). Foreground batches are smaller so the current
 * line appears sooner; background batches sit on the limit.
 */
export const BATCH_SIZE_FREE_FOREGROUND = 6;
export const BATCH_SIZE_FREE_BACKGROUND = 12;
export const BATCH_SIZE_AI_FOREGROUND = 12;
export const BATCH_SIZE_AI_BACKGROUND = 18;

/** Coverage at which the remaining subtitles are filled in the background. */
export const AUTO_COMPLETE_COVERAGE = 0.9;
export const AUTO_COMPLETE_CONCURRENCY = 1;

/** Two workers is the safe middle ground for phone networks and free APIs. */
export const TRANSLATE_CONCURRENCY = 2;
/** One delayed retry is allowed for a transient batch failure. */
export const TRANSLATE_RETRY_DELAY_MS = 2000;
/**
 * After this many consecutive misses a cue is paused for a cooldown instead of
 * being failed for the rest of the session; a recovered cue is retried once the
 * cooldown expires.
 */
export const CUE_MISS_THRESHOLD = 2;
/** How long a cue stays excluded after reaching the miss threshold. */
export const CUE_MISS_COOLDOWN_MS = 30_000;
/** Playback anchors arrive every ~900ms; applying them once per second is enough. */
export const ANCHOR_THROTTLE_MS = 1000;
/** Cache writes replace a whole-video snapshot, so throttle them. */
export const CACHE_WRITE_THROTTLE_MS = 3000;
/** Progress callbacks carry the whole cue array; throttle React setState. */
export const PROGRESS_THROTTLE_MS = 300;

/** Full-list batch translation (export / manual translate-all). */
export const CUE_LIST_BATCH_SIZE = 12;

/** Title cache bounds and debounce. */
export const TITLE_CACHE_LIMIT = 3000;
export const TITLE_CACHE_SAVE_DELAY_MS = 1500;
export const TITLE_CACHE_ENTRY_PREFIX = 'title-cache:';
/**
 * Prefix for the translate-service title cache. Kept in a separate namespace
 * from the library title translation cache so the two caches never load, trim
 * or evict each other's entries; both still fall under the shared
 * `title-cache` cache-clear category.
 */
export const SERVICE_TITLE_CACHE_PREFIX = 'title-cache:svc:';

/** Quick-switch defaults (reference app: wait for Google, then use on-device). */
export const QUICK_SWITCH_WAIT_MS = 3000;
export const QUICK_SWITCH_RECHECK_MS = 2 * 60 * 1000;
export const FALLBACK_NOTICE_MAX_AGE_MS = 20000;

/** Request timeout bounds shared with the legacy settings page. */
export const DEFAULT_REQUEST_TIMEOUT_MS = 20000;
export const MIN_REQUEST_TIMEOUT_MS = 5000;
export const MAX_REQUEST_TIMEOUT_MS = 120000;

export function normalizeRequestTimeoutMs(value: unknown): number {
  const parsed =
    typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : Number.NaN;
  if (!Number.isFinite(parsed)) return DEFAULT_REQUEST_TIMEOUT_MS;
  return Math.min(MAX_REQUEST_TIMEOUT_MS, Math.max(MIN_REQUEST_TIMEOUT_MS, parsed));
}

export function resolveRequestTimeoutMs(settings: { requestTimeoutMs?: unknown }): number {
  return normalizeRequestTimeoutMs(settings.requestTimeoutMs);
}

const AI_PROVIDERS: readonly ProviderId[] = ['deepseek', 'siliconflow', 'openrouter', 'openai'];

export function isAiProvider(provider: ProviderId): provider is AiProviderId {
  return AI_PROVIDERS.includes(provider);
}

/**
 * Batch size for the scheduling layer. `auto` starts on the free order, so it
 * uses free sizes until a paid fallback actually answers; the session then
 * switches to the AI sizes for the rest of the run.
 */
export function batchSizeForProvider(provider: ProviderId, background: boolean): number {
  if (isAiProvider(provider)) {
    return background ? BATCH_SIZE_AI_BACKGROUND : BATCH_SIZE_AI_FOREGROUND;
  }
  return background ? BATCH_SIZE_FREE_BACKGROUND : BATCH_SIZE_FREE_FOREGROUND;
}
