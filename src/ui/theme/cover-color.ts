import { deriveAmbientTintFromCoverBytes, type AmbientTint } from '@/src/core/foundation';

/**
 * Runtime cover-colour sampling for the dynamic ambient background (§7).
 * LRU cache keyed by content id keeps repeated mounts / route changes instant;
 * any network, decode or offline failure returns null so callers fall back to
 * the static ambient gradient.
 */

export const COVER_TINT_CACHE_LIMIT = 32;
const FETCH_TIMEOUT_MS = 8000;

const tintCache = new Map<string, AmbientTint | null>();
const inflight = new Map<string, Promise<AmbientTint | null>>();

/** Returns `undefined` on cache miss, `null` when cached as "no tint". */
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
  }
}

export function resetCoverTintCache(): void {
  tintCache.clear();
  inflight.clear();
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('cover-tint-timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export function sampleCoverTint(coverUri: string, key: string): Promise<AmbientTint | null> {
  const cached = getCachedCoverTint(key);
  if (cached !== undefined) return Promise.resolve(cached);
  const pending = inflight.get(key);
  if (pending) return pending;

  const task = (async () => {
    try {
      const response = await withTimeout(fetch(coverUri), FETCH_TIMEOUT_MS);
      if (!response.ok) return null;
      const buffer = await withTimeout(response.arrayBuffer(), FETCH_TIMEOUT_MS);
      const tint = deriveAmbientTintFromCoverBytes(new Uint8Array(buffer));
      storeCoverTint(key, tint);
      return tint;
    } catch {
      return null;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, task);
  return task;
}
