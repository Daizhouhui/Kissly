import {
  createLogger,
  deriveAmbientTintFromCoverBytes,
  type AmbientTint,
  type Logger,
} from '@/src/core/foundation';

/**
 * Runtime cover-colour sampling for the dynamic ambient background (§7).
 * LRU cache keyed by content id keeps repeated mounts / route changes instant;
 * any network, decode or offline failure returns null so callers fall back to
 * the static ambient gradient.
 *
 * Failure observability: failures are reported through the foundation logger.
 * The cover URL / any credentials are never passed to the log, and each
 * reason + cache key is reported at most once per cache lifetime to avoid log
 * spam on repeated mounts or offline retries. When a cache key is evicted from
 * the LRU, its failure guards are dropped too, so a later failure for the same
 * key is reported again. The sampling algorithm and static fallback are
 * unchanged.
 */

export const COVER_TINT_CACHE_LIMIT = 32;
export const COVER_TINT_FETCH_TIMEOUT_MS = 8000;

const tintCache = new Map<string, AmbientTint | null>();
const inflight = new Map<string, Promise<AmbientTint | null>>();

/** One-shot guard: a failure reason is reported at most once per cache key. */
const reportedFailures = new Set<string>();

const defaultLogger = createLogger({ scope: 'ambient' });

type SampleFailureReason = 'fetch-error' | 'timeout' | 'http-status' | 'decode-error' | 'no-tint';

export type CoverTintSampleOptions = {
  logger?: Logger;
};

/** Drops every one-shot failure guard recorded for a cache key (LRU eviction). */
function purgeFailuresForKey(key: string): void {
  const suffix = `:${key}`;
  for (const entry of reportedFailures) {
    if (entry.endsWith(suffix)) reportedFailures.delete(entry);
  }
}

function reportSampleFailure(
  logger: Logger,
  reason: SampleFailureReason,
  cacheKey: string,
  data: Record<string, unknown> | undefined,
  error?: unknown,
): void {
  const dedupKey = `${reason}:${cacheKey}`;
  if (reportedFailures.has(dedupKey)) return;
  reportedFailures.add(dedupKey);
  const payload: Record<string, unknown> = { cacheKey, reason, ...data };
  if (reason === 'no-tint') {
    logger.debug('ambient cover tint produced no tint; static fallback kept', payload);
  } else {
    logger.warn('ambient cover tint sampling failed; static fallback kept', payload, error);
  }
}

export function getCachedCoverTint(key: string): AmbientTint | null | undefined {
  if (!tintCache.has(key)) return undefined;
  const value = tintCache.get(key) ?? null;
  // Touch for LRU ordering.
  tintCache.delete(key);
  tintCache.set(key, value);
  return value;
}

export function storeCoverTint(key: string, tint: AmbientTint | null): void {
  if (tintCache.has(key)) tintCache.delete(key);
  tintCache.set(key, tint);
  while (tintCache.size > COVER_TINT_CACHE_LIMIT) {
    const oldest = tintCache.keys().next().value;
    if (oldest === undefined) break;
    tintCache.delete(oldest);
    purgeFailuresForKey(oldest);
  }
}

export function resetCoverTintCache(): void {
  tintCache.clear();
  inflight.clear();
  reportedFailures.clear();
}

const TIMEOUT_ERROR_NAME = 'cover-tint-timeout';

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error('cover-tint-timeout');
      error.name = TIMEOUT_ERROR_NAME;
      reject(error);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === TIMEOUT_ERROR_NAME;
}

/** Returns `undefined` on cache miss, `null` when cached as "no tint". */
export function sampleCoverTint(
  coverUri: string,
  key: string,
  options: CoverTintSampleOptions = {},
): Promise<AmbientTint | null> {
  const logger = options.logger ?? defaultLogger;
  const cached = getCachedCoverTint(key);
  if (cached !== undefined) return Promise.resolve(cached);
  const pending = inflight.get(key);
  if (pending) return pending;

  const task = (async () => {
    let byteLength: number | undefined;
    try {
      const response = await withTimeout(fetch(coverUri), COVER_TINT_FETCH_TIMEOUT_MS);
      if (!response.ok) {
        reportSampleFailure(logger, 'http-status', key, { status: response.status });
        return null;
      }
      const buffer = await withTimeout(response.arrayBuffer(), COVER_TINT_FETCH_TIMEOUT_MS);
      byteLength = buffer.byteLength;
      let tint: AmbientTint | null;
      try {
        tint = deriveAmbientTintFromCoverBytes(new Uint8Array(buffer));
      } catch (error) {
        reportSampleFailure(logger, 'decode-error', key, { byteLength }, error);
        return null;
      }
      if (tint === null) {
        reportSampleFailure(logger, 'no-tint', key, { byteLength });
      }
      storeCoverTint(key, tint);
      return tint;
    } catch (error) {
      const reason: SampleFailureReason = isTimeoutError(error) ? 'timeout' : 'fetch-error';
      reportSampleFailure(logger, reason, key, { byteLength }, error);
      return null;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, task);
  return task;
}
