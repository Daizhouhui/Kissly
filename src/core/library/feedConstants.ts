/** Shared feed loading budgets (legacy `src/core/youtube/constants.ts` values). */
export const CHANNEL_BATCH_SIZE = 20;

export const HOME_POOL_LIMIT = 2000;
export const HOME_FIRST_BATCH = 8;
export const HOME_CONCURRENCY = 8;
export const HOME_REQUEST_TIMEOUT_MS = 20_000;
/** Pull-to-refresh waits for every channel, so cap slow channels sooner. */
export const HOME_REFRESH_TIMEOUT_MS = 10_000;
/** Hard ceiling for pull-to-refresh so one slow channel can't stall the spinner. */
export const HOME_REFRESH_BUDGET_MS = 6_000;

/** The home pool stays usable for a week, but is refreshed after 30 minutes. */
export const FEED_FRESH_TTL = 30 * 60 * 1000;
export const FEED_STORE_TTL = 7 * 24 * 60 * 60 * 1000;

export const HOME_POOL_CACHE_KEY = 'feed:home-pool';
export const CHANNEL_FIRST_CACHE_PREFIX = 'channel:first:';

/**
 * Deterministic signature of the subscription channel set (order and duplicates
 * independent). The home pool is derived per subscription set, so the cache key
 * must reflect that set: adding/removing a channel must not keep the previous
 * pool's videos fresh.
 */
export function homePoolCacheKey(channelIds: readonly string[]): string {
  const signature = [...new Set(channelIds.filter(Boolean))].sort().join('+');
  return signature ? `${HOME_POOL_CACHE_KEY}:${signature}` : HOME_POOL_CACHE_KEY;
}
