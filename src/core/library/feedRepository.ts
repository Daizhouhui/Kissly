import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { err, ok, toAppError, type AppError, type Result } from '../foundation/result';
import {
  mergeChannelItems,
  mergeHomePool,
  takeChannelBatch,
  uniqueVideoItems,
} from './feedBatches';
import {
  CHANNEL_BATCH_SIZE,
  CHANNEL_FIRST_CACHE_PREFIX,
  FEED_FRESH_TTL,
  HOME_FIRST_BATCH,
  HOME_POOL_CACHE_KEY,
  HOME_POOL_LIMIT,
  homePoolCacheKey,
} from './feedConstants';
import { feedFooterState, hasMoreFeed, shouldStopAutoPagination } from './feedPolicy';
import {
  buildWatchingItems,
  indexSubscriptionsByTitle,
  indexVideoPool,
  selectWatchingEntries,
} from './feedSelectors';
import { isPodcastEpisode } from './podcastPolicy';
import type {
  ChannelFeedCacheEntry,
  ChannelFeedResult,
  ChannelSourceLike,
  FeedCacheEntry,
  FeedRepositoryState,
  HomeFeedResult,
  HistoryItem,
  Subscription,
  VideoItem,
  VideoSummaryLike,
} from './types';

function fallbackThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function normalizeVideoItem(value: unknown): VideoItem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const videoId = typeof raw.videoId === 'string' ? raw.videoId.trim() : '';
  if (!videoId) return null;
  const nonEmpty = (input: unknown) => (typeof input === 'string' && input ? input : undefined);
  return {
    videoId,
    title: nonEmpty(raw.title) ?? videoId,
    translatedTitle: nonEmpty(raw.translatedTitle),
    channelId: typeof raw.channelId === 'string' ? raw.channelId : '',
    channelTitle: typeof raw.channelTitle === 'string' ? raw.channelTitle : '',
    channelAvatar: nonEmpty(raw.channelAvatar),
    published: Number(raw.published) || 0,
    thumbnail: nonEmpty(raw.thumbnail) ?? fallbackThumbnail(videoId),
    duration:
      typeof raw.duration === 'number' && Number.isFinite(raw.duration) ? raw.duration : undefined,
    viewCount:
      typeof raw.viewCount === 'number' && Number.isFinite(raw.viewCount)
        ? raw.viewCount
        : undefined,
    isShort: raw.isShort === true ? true : undefined,
  };
}

function toVideoItem(summary: VideoSummaryLike): VideoItem {
  return {
    videoId: summary.videoId,
    title: summary.title || summary.videoId,
    channelId: summary.channelId || '',
    channelTitle: summary.channelTitle || '',
    published: Number(summary.published) || 0,
    thumbnail: summary.thumbnail || fallbackThumbnail(summary.videoId),
    channelAvatar: summary.channelAvatar || undefined,
    duration:
      typeof summary.duration === 'number' && Number.isFinite(summary.duration)
        ? summary.duration
        : undefined,
    viewCount:
      typeof summary.viewCount === 'number' && Number.isFinite(summary.viewCount)
        ? summary.viewCount
        : undefined,
    isShort: summary.isShort === true ? true : undefined,
  };
}

type ChannelFeedState = {
  items: VideoItem[];
  buffer: VideoItem[];
  exhausted: boolean;
  updatedAt: number;
};

export type FeedRepositoryOptions = {
  kv: KeyValueStore;
  channelSource: ChannelSourceLike;
  clock?: Clock;
  logger?: Logger;
  poolLimit?: number;
  firstBatch?: number;
  batchSize?: number;
  freshTtlMs?: number;
};

export type FeedRepository = {
  loadHomeFeed(input: { channelIds: string[]; force?: boolean }): Promise<Result<HomeFeedResult>>;
  loadMoreHome(): Promise<Result<HomeFeedResult>>;
  loadChannelFeed(
    channelId: string,
    options?: { force?: boolean },
  ): Promise<Result<ChannelFeedResult>>;
  loadMoreChannel(channelId: string): Promise<Result<ChannelFeedResult>>;
  loadPodcastFeed(input: { channelIds: string[]; force?: boolean }): Promise<Result<VideoItem[]>>;
  watchingItems(history: HistoryItem[], subscriptions: Subscription[]): VideoItem[];
  clearCache(): Promise<Result<void>>;
  getState(): FeedRepositoryState;
};

/**
 * Feed aggregation repository: home pool (cached, capped, batched), channel
 * first-page cache + batches, podcast filtering and "watching" derivation.
 * Data fetching is delegated to the injected youtube-data `ChannelSource`
 * structural interface; caching uses the foundation KeyValueStore.
 */
export function createFeedRepository(options: FeedRepositoryOptions): FeedRepository {
  const clock = options.clock ?? systemClock;
  const logger = options.logger;
  const poolLimit = options.poolLimit ?? HOME_POOL_LIMIT;
  const firstBatch = options.firstBatch ?? HOME_FIRST_BATCH;
  const batchSize = options.batchSize ?? CHANNEL_BATCH_SIZE;
  const freshTtlMs = options.freshTtlMs ?? FEED_FRESH_TTL;

  let pool: VideoItem[] = [];
  let visibleCount = 0;
  let updatedAt = 0;
  let hasLiveChannel = false;
  let lastChannelIds: string[] = [];
  let exhausted = false;
  let moreIssue = false;
  let attempts = 0;
  let failures = 0;
  let status: FeedRepositoryState['status'] = 'idle';
  let lastError: AppError | undefined;
  const channelStates = new Map<string, ChannelFeedState>();

  const readCache = async <T extends { updatedAt: number; items: VideoItem[] }>(
    key: string,
  ): Promise<T | null> => {
    try {
      const raw = await options.kv.get<unknown>(key);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      const record = raw as Record<string, unknown>;
      const items = Array.isArray(record.items)
        ? record.items.map(normalizeVideoItem).filter((item): item is VideoItem => item !== null)
        : [];
      return {
        ...(record as object),
        updatedAt: Number(record.updatedAt) || 0,
        items,
      } as T;
    } catch (error) {
      logger?.warn('feed cache read failed', { key }, toAppError(error, 'storage'));
      return null;
    }
  };

  const writeCache = async (key: string, value: unknown): Promise<void> => {
    try {
      await options.kv.set(key, value);
    } catch (error) {
      logger?.warn('feed cache write failed', { key }, toAppError(error, 'storage'));
    }
  };

  const buildHomeResult = (fromCache: boolean): HomeFeedResult => {
    const hasMore =
      !exhausted &&
      hasMoreFeed({
        visibleCount,
        poolLength: pool.length,
        poolLimit,
        hasLiveChannel,
      });
    return {
      items: pool.slice(0, visibleCount),
      pool: [...pool],
      visibleCount,
      hasMore,
      footer: feedFooterState({ watching: false, moreIssue, hasMore }),
      fromCache,
      updatedAt,
    };
  };

  const loadHomeFeed: FeedRepository['loadHomeFeed'] = async ({ channelIds, force }) => {
    status = 'loading';
    lastError = undefined;
    const now = clock.now();
    // The home pool is derived from the subscription set. If the set changed
    // since the last load, drop the stale in-memory pool before reading the
    // per-set cache, so videos from a just-unsubscribed channel cannot linger.
    const setChanged =
      lastChannelIds.length > 0 &&
      homePoolCacheKey(lastChannelIds) !== homePoolCacheKey(channelIds);
    if (setChanged) {
      pool = [];
      visibleCount = 0;
      updatedAt = 0;
      exhausted = false;
      moreIssue = false;
      attempts = 0;
      failures = 0;
    }
    lastChannelIds = [...channelIds];
    hasLiveChannel = channelIds.length > 0;
    const cacheKey = homePoolCacheKey(channelIds);

    if (!force) {
      const cached = await readCache<FeedCacheEntry>(cacheKey);
      if (cached && cached.items.length > 0 && now - cached.updatedAt < freshTtlMs) {
        pool = cached.items;
        updatedAt = cached.updatedAt;
        visibleCount = Math.min(firstBatch, pool.length);
        exhausted = false;
        moreIssue = false;
        attempts = 0;
        failures = 0;
        status = 'ready';
        return ok(buildHomeResult(true));
      }
    }

    const fetched = await options.channelSource.listFeed(channelIds, {
      limit: poolLimit,
      force,
    });
    if (!fetched.ok) {
      status = 'error';
      lastError = fetched.error;
      logger?.warn('home feed load failed', { channels: channelIds.length }, fetched.error);
      return err(fetched.error);
    }
    const incoming = fetched.value.map(toVideoItem).filter((item) => Boolean(item.videoId));
    pool = mergeHomePool(pool, incoming, poolLimit);
    updatedAt = now;
    visibleCount = Math.min(firstBatch, pool.length);
    exhausted = false;
    moreIssue = false;
    attempts = 0;
    failures = 0;
    status = 'ready';
    await writeCache(cacheKey, { updatedAt, items: pool });
    return ok(buildHomeResult(false));
  };

  const loadMoreHome: FeedRepository['loadMoreHome'] = async () => {
    if (pool.length === 0 && lastChannelIds.length > 0) {
      return loadHomeFeed({ channelIds: lastChannelIds, force: true });
    }
    if (visibleCount < pool.length) {
      visibleCount = Math.min(pool.length, visibleCount + batchSize);
      moreIssue = false;
      return ok(buildHomeResult(false));
    }
    if (exhausted || !hasLiveChannel || lastChannelIds.length === 0) {
      return ok(buildHomeResult(false));
    }
    attempts += 1;
    const fetched = await options.channelSource.listFeed(lastChannelIds, {
      limit: poolLimit,
      force: true,
    });
    if (!fetched.ok) {
      failures += 1;
      moreIssue = true;
      if (shouldStopAutoPagination({ attempts, failures, grew: false, anyLive: hasLiveChannel })) {
        exhausted = true;
      }
      logger?.warn('home feed load more failed', { attempts, failures }, fetched.error);
      return ok(buildHomeResult(false));
    }
    const incoming = fetched.value.map(toVideoItem);
    const merged = mergeHomePool(pool, incoming, poolLimit);
    const grew = merged.length > pool.length;
    pool = merged;
    if (grew) {
      updatedAt = clock.now();
      visibleCount = Math.min(pool.length, visibleCount + batchSize);
      moreIssue = false;
      failures = 0;
      exhausted = false;
      await writeCache(homePoolCacheKey(lastChannelIds), { updatedAt, items: pool });
      return ok(buildHomeResult(false));
    }
    // The source has no continuation cursor: a successful refetch that adds
    // nothing new means there is nothing more to paginate.
    exhausted = true;
    moreIssue = false;
    return ok(buildHomeResult(false));
  };

  const loadChannelFeed: FeedRepository['loadChannelFeed'] = async (channelId, channelOptions) => {
    status = 'loading';
    lastError = undefined;
    const now = clock.now();
    const cacheKey = `${CHANNEL_FIRST_CACHE_PREFIX}${channelId}`;
    if (!channelOptions?.force) {
      const cached = await readCache<ChannelFeedCacheEntry>(cacheKey);
      if (cached && cached.items.length > 0 && now - cached.updatedAt < freshTtlMs) {
        const items = uniqueVideoItems(cached.items);
        const batch = takeChannelBatch(items, batchSize);
        const channelExhausted = cached.exhausted ?? items.length < batchSize;
        channelStates.set(channelId, {
          items,
          buffer: batch.rest,
          exhausted: channelExhausted,
          updatedAt: cached.updatedAt,
        });
        status = 'ready';
        return ok({
          items: batch.batch,
          buffer: batch.rest,
          exhausted: channelExhausted,
          fromCache: true,
          updatedAt: cached.updatedAt,
        });
      }
    }
    const fetchLimit = batchSize * 2;
    const fetched = await options.channelSource.listVideos(channelId, {
      limit: fetchLimit,
      force: channelOptions?.force,
    });
    if (!fetched.ok) {
      status = 'error';
      lastError = fetched.error;
      logger?.warn('channel feed load failed', { channelId }, fetched.error);
      return err(fetched.error);
    }
    const items = uniqueVideoItems(fetched.value.map(toVideoItem));
    const channelExhausted = fetched.value.length < fetchLimit;
    const batch = takeChannelBatch(items, batchSize);
    channelStates.set(channelId, {
      items,
      buffer: batch.rest,
      exhausted: channelExhausted,
      updatedAt: now,
    });
    status = 'ready';
    await writeCache(cacheKey, { updatedAt: now, items, exhausted: channelExhausted });
    return ok({
      items: batch.batch,
      buffer: batch.rest,
      exhausted: channelExhausted,
      fromCache: false,
      updatedAt: now,
    });
  };

  const loadMoreChannel: FeedRepository['loadMoreChannel'] = async (channelId) => {
    const state = channelStates.get(channelId);
    if (!state) return loadChannelFeed(channelId);
    if (state.buffer.length > 0) {
      const batch = takeChannelBatch(state.buffer, batchSize);
      state.buffer = batch.rest;
      return ok({
        items: batch.batch,
        buffer: state.buffer,
        exhausted: state.exhausted,
        fromCache: false,
        updatedAt: state.updatedAt,
      });
    }
    if (state.exhausted) {
      return ok({
        items: [],
        buffer: [],
        exhausted: true,
        fromCache: false,
        updatedAt: state.updatedAt,
      });
    }
    const fetchLimit = batchSize * 2;
    const fetched = await options.channelSource.listVideos(channelId, {
      limit: fetchLimit,
      force: true,
    });
    if (!fetched.ok) {
      logger?.warn('channel feed load more failed', { channelId }, fetched.error);
      return err(fetched.error);
    }
    const incoming = uniqueVideoItems(fetched.value.map(toVideoItem));
    const known = new Set(state.items.map((item) => item.videoId));
    const fresh = incoming.filter((item) => !known.has(item.videoId));
    if (fresh.length === 0) {
      state.exhausted = true;
      return ok({
        items: [],
        buffer: [],
        exhausted: true,
        fromCache: false,
        updatedAt: state.updatedAt,
      });
    }
    state.items = mergeChannelItems(state.items, fresh);
    state.exhausted = fetched.value.length < fetchLimit;
    state.updatedAt = clock.now();
    const batch = takeChannelBatch(fresh, batchSize);
    state.buffer = batch.rest;
    return ok({
      items: batch.batch,
      buffer: state.buffer,
      exhausted: state.exhausted,
      fromCache: false,
      updatedAt: state.updatedAt,
    });
  };

  return {
    loadHomeFeed,
    loadMoreHome,
    loadChannelFeed,
    loadMoreChannel,
    async loadPodcastFeed({ channelIds, force }) {
      const home = await loadHomeFeed({ channelIds, force });
      if (!home.ok) return home;
      return ok(home.value.pool.filter(isPodcastEpisode));
    },
    watchingItems(history, subscriptions) {
      const watching = selectWatchingEntries(history);
      return buildWatchingItems(
        watching,
        indexVideoPool(pool),
        indexSubscriptionsByTitle(subscriptions),
      );
    },
    async clearCache() {
      try {
        const homeKeys = await options.kv.keys(HOME_POOL_CACHE_KEY);
        for (const key of homeKeys) await options.kv.delete(key);
        const keys = await options.kv.keys(CHANNEL_FIRST_CACHE_PREFIX);
        for (const key of keys) await options.kv.delete(key);
        pool = [];
        visibleCount = 0;
        updatedAt = 0;
        exhausted = false;
        moreIssue = false;
        attempts = 0;
        failures = 0;
        channelStates.clear();
        status = 'idle';
        lastError = undefined;
        return ok(undefined);
      } catch (error) {
        const appError = toAppError(error, 'storage');
        logger?.warn('feed cache clear failed', undefined, appError);
        return err(appError);
      }
    },
    getState: () => ({
      status,
      error: lastError,
      updatedAt,
      poolSize: pool.length,
    }),
  };
}
