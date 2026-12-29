import { createManualClock } from '../../foundation/clock';
import { createMemoryKeyValueStore } from '../../foundation/kv';
import { createLogger } from '../../foundation/log';
import { AppError, err, ok, type Result } from '../../foundation/result';
import {
  CHANNEL_BATCH_SIZE,
  CHANNEL_FIRST_CACHE_PREFIX,
  createFeedRepository,
  FEED_FRESH_TTL,
  HOME_FIRST_BATCH,
  HOME_POOL_CACHE_KEY,
  HOME_POOL_LIMIT,
  homePoolCacheKey,
  type ChannelSourceLike,
  type ChannelSummaryLike,
  type HistoryItem,
  type Subscription,
  type VideoItem,
  type VideoSummaryLike,
} from '../index';

function summary(
  index: number,
  channelId = 'UC-a',
  extra: Partial<VideoSummaryLike> = {},
): VideoSummaryLike {
  return {
    videoId: `v${index}`,
    title: `Video ${index}`,
    channelId,
    channelTitle: `Channel ${channelId}`,
    published: 1_700_000_000_000 + index,
    thumbnail: `https://i.ytimg.com/vi/v${index}/hqdefault.jpg`,
    ...extra,
  };
}

type SourceCalls = {
  getChannel: string[];
  listVideos: Array<{ channelId: string; options?: { limit?: number; force?: boolean } }>;
  listFeed: Array<{ channelIds: string[]; options?: { limit?: number; force?: boolean } }>;
};

function makeSource(overrides: Partial<ChannelSourceLike> = {}) {
  const calls: SourceCalls = { getChannel: [], listVideos: [], listFeed: [] };
  const source: ChannelSourceLike = {
    async getChannel(channelId): Promise<Result<ChannelSummaryLike>> {
      calls.getChannel.push(channelId);
      if (overrides.getChannel) return overrides.getChannel(channelId);
      return ok({ channelId, title: `Channel ${channelId}`, author: `Channel ${channelId}` });
    },
    async listVideos(channelId, options) {
      calls.listVideos.push({ channelId, options });
      if (overrides.listVideos) return overrides.listVideos(channelId, options);
      return ok(Array.from({ length: 40 }, (_, index) => summary(index, channelId)));
    },
    async listFeed(channelIds, options) {
      calls.listFeed.push({ channelIds: [...channelIds], options });
      if (overrides.listFeed) return overrides.listFeed(channelIds, options);
      return ok(Array.from({ length: 20 }, (_, index) => summary(index)));
    },
  };
  return { source, calls };
}

function makeRepo(
  sourceOptions: Partial<ChannelSourceLike> = {},
  repoOptions: Partial<Parameters<typeof createFeedRepository>[0]> = {},
  initial: Record<string, unknown> = {},
  now = 10_000,
) {
  const kv = createMemoryKeyValueStore(initial);
  const clock = createManualClock(now);
  const logger = createLogger({ sink: () => undefined });
  const { source, calls } = makeSource(sourceOptions);
  const repo = createFeedRepository({ kv, channelSource: source, clock, logger, ...repoOptions });
  return { kv, clock, repo, calls };
}

describe('library/FeedRepository home feed', () => {
  it('fetches the home pool, reveals the first batch and caches it', async () => {
    const { repo, calls, kv } = makeRepo();
    const result = await repo.loadHomeFeed({ channelIds: ['UC-a', 'UC-b'] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(calls.listFeed).toHaveLength(1);
    expect(calls.listFeed[0]).toEqual({
      channelIds: ['UC-a', 'UC-b'],
      options: { limit: HOME_POOL_LIMIT, force: undefined },
    });
    expect(result.value.pool).toHaveLength(20);
    expect(result.value.items).toHaveLength(HOME_FIRST_BATCH);
    expect(result.value.visibleCount).toBe(HOME_FIRST_BATCH);
    expect(result.value.fromCache).toBe(false);
    expect(result.value.hasMore).toBe(true);
    expect(result.value.footer).toBe('loading-more');
    expect(result.value.updatedAt).toBe(10_000);
    expect(repo.getState()).toEqual({
      status: 'ready',
      error: undefined,
      updatedAt: 10_000,
      poolSize: 20,
    });
    const cached = kv.snapshot()[homePoolCacheKey(['UC-a', 'UC-b'])] as {
      updatedAt: number;
      items: VideoItem[];
    };
    expect(cached.updatedAt).toBe(10_000);
    expect(cached.items).toHaveLength(20);
  });

  it('serves the fresh cache without hitting the network', async () => {
    const { repo, calls, clock } = makeRepo();
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    clock.advance(FEED_FRESH_TTL - 1);
    const cached = await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    expect(cached.ok).toBe(true);
    if (!cached.ok) return;
    expect(cached.value.fromCache).toBe(true);
    expect(cached.value.items).toHaveLength(HOME_FIRST_BATCH);
    expect(calls.listFeed).toHaveLength(1);
  });

  it('treats the home pool cache key as order-insensitive for the same set', async () => {
    const { repo, calls } = makeRepo();
    await repo.loadHomeFeed({ channelIds: ['UC-a', 'UC-b'] });
    const cached = await repo.loadHomeFeed({ channelIds: ['UC-b', 'UC-a'] });
    expect(cached.ok).toBe(true);
    if (!cached.ok) return;
    expect(cached.value.fromCache).toBe(true);
    expect(calls.listFeed).toHaveLength(1);
  });

  it('drops the stale pool and re-fetches when the subscription set changes', async () => {
    let round = 0;
    const { repo, calls } = makeRepo({
      async listFeed() {
        round += 1;
        const base = round === 1 ? 0 : 100;
        return ok(Array.from({ length: 10 }, (_, index) => summary(base + index)));
      },
    });
    const first = await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    expect(first.ok && first.value.pool).toHaveLength(10);
    const next = await repo.loadHomeFeed({ channelIds: ['UC-b', 'UC-c'] });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.value.fromCache).toBe(false);
    expect(calls.listFeed).toHaveLength(2);
    expect([...next.value.pool.map((item) => item.videoId)].sort()).toEqual(
      Array.from({ length: 10 }, (_, index) => `v${100 + index}`),
    );
  });

  it('refetches when the cache is stale or force is set', async () => {
    const { repo, calls, clock } = makeRepo();
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    clock.advance(FEED_FRESH_TTL);
    const stale = await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    expect(stale.ok && stale.value.fromCache).toBe(false);
    expect(calls.listFeed).toHaveLength(2);
    const forced = await repo.loadHomeFeed({ channelIds: ['UC-a'], force: true });
    expect(forced.ok && forced.value.fromCache).toBe(false);
    expect(calls.listFeed).toHaveLength(3);
    expect(calls.listFeed[2].options?.force).toBe(true);
  });

  it('surfaces network errors and keeps the error state', async () => {
    const { repo } = makeRepo({
      async listFeed() {
        return err(AppError.network('offline'));
      },
    });
    const result = await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('network');
    const state = repo.getState();
    expect(state.status).toBe('error');
    expect(state.error?.kind).toBe('network');
  });

  it('reveals buffered items on loadMoreHome before refetching', async () => {
    const { repo, calls } = makeRepo({
      async listFeed() {
        return ok(Array.from({ length: 60 }, (_, index) => summary(index)));
      },
    });
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    const more = await repo.loadMoreHome();
    expect(more.ok).toBe(true);
    if (!more.ok) return;
    expect(more.value.visibleCount).toBe(HOME_FIRST_BATCH + CHANNEL_BATCH_SIZE);
    expect(more.value.items).toHaveLength(HOME_FIRST_BATCH + CHANNEL_BATCH_SIZE);
    expect(calls.listFeed).toHaveLength(1);
  });

  it('refetches on loadMoreHome when the pool is fully revealed and grows the pool', async () => {
    let round = 0;
    const { repo, calls } = makeRepo({
      async listFeed() {
        round += 1;
        const base = round === 1 ? 0 : 100;
        return ok(Array.from({ length: 20 }, (_, index) => summary(base + index)));
      },
    });
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    await repo.loadMoreHome();
    const more = await repo.loadMoreHome();
    expect(more.ok).toBe(true);
    if (!more.ok) return;
    expect(calls.listFeed).toHaveLength(2);
    expect(calls.listFeed[1].options?.force).toBe(true);
    expect(more.value.pool).toHaveLength(40);
    expect(more.value.visibleCount).toBe(40);
  });

  it('marks the footer page-failed when loadMoreHome fails and recovers on success', async () => {
    let fail = false;
    const { repo } = makeRepo({
      async listFeed(_channelIds, options) {
        if (options?.force && fail) return err(AppError.network('timeout'));
        return ok(Array.from({ length: 20 }, (_, index) => summary(index)));
      },
    });
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    await repo.loadMoreHome();
    fail = true;
    const failed = await repo.loadMoreHome();
    expect(failed.ok).toBe(true);
    if (!failed.ok) return;
    expect(failed.value.footer).toBe('page-failed');
    expect(failed.value.hasMore).toBe(false);
    const stopped = await repo.loadMoreHome();
    expect(stopped.ok && stopped.value.footer).toBe('page-failed');
    fail = false;
    const refreshed = await repo.loadHomeFeed({ channelIds: ['UC-a'], force: true });
    expect(refreshed.ok && refreshed.value.footer).toBe('loading-more');
  });

  it('stops auto pagination when refetching yields nothing new', async () => {
    const { repo, calls } = makeRepo({
      async listFeed() {
        return ok(Array.from({ length: 20 }, (_, index) => summary(index)));
      },
    });
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    await repo.loadMoreHome();
    expect(calls.listFeed).toHaveLength(1);
    const first = await repo.loadMoreHome();
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.hasMore).toBe(false);
    expect(first.value.footer).toBe('end');
    expect(calls.listFeed).toHaveLength(2);
    const second = await repo.loadMoreHome();
    expect(second.ok && second.value.hasMore).toBe(false);
    expect(calls.listFeed).toHaveLength(2);
  });

  it('ends pagination when there are no live channels', async () => {
    const { repo, calls } = makeRepo({
      async listFeed() {
        return ok(Array.from({ length: HOME_FIRST_BATCH }, (_, index) => summary(index)));
      },
    });
    const result = await repo.loadHomeFeed({ channelIds: [] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.hasMore).toBe(false);
    expect(result.value.footer).toBe('end');
    const more = await repo.loadMoreHome();
    expect(more.ok && more.value.hasMore).toBe(false);
    expect(calls.listFeed).toHaveLength(1);
  });

  it('reloads from scratch when loadMoreHome runs with an empty pool', async () => {
    const { repo, calls } = makeRepo();
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    await repo.clearCache();
    const more = await repo.loadMoreHome();
    expect(more.ok).toBe(true);
    expect(calls.listFeed).toHaveLength(2);
    expect(calls.listFeed[1].options?.force).toBe(true);
  });

  it('caps the pool at the configured limit', async () => {
    const { repo } = makeRepo(
      {
        async listFeed() {
          return ok(Array.from({ length: 30 }, (_, index) => summary(index)));
        },
      },
      { poolLimit: 25 },
    );
    const result = await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    expect(result.ok && result.value.pool).toHaveLength(25);
  });
});

describe('library/FeedRepository channel feed', () => {
  it('fetches two batches worth, shows one and buffers the rest', async () => {
    const { repo, calls, kv } = makeRepo();
    const result = await repo.loadChannelFeed('UC-a');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(calls.listVideos).toEqual([
      { channelId: 'UC-a', options: { limit: CHANNEL_BATCH_SIZE * 2, force: undefined } },
    ]);
    expect(result.value.items).toHaveLength(CHANNEL_BATCH_SIZE);
    expect(result.value.buffer).toHaveLength(CHANNEL_BATCH_SIZE);
    expect(result.value.exhausted).toBe(false);
    expect(result.value.fromCache).toBe(false);
    const cached = kv.snapshot()[`${CHANNEL_FIRST_CACHE_PREFIX}UC-a`] as {
      updatedAt: number;
      items: VideoItem[];
      exhausted: boolean;
    };
    expect(cached.items).toHaveLength(40);
    expect(cached.exhausted).toBe(false);
  });

  it('serves the channel cache within the fresh TTL', async () => {
    const { repo, calls, clock } = makeRepo();
    await repo.loadChannelFeed('UC-a');
    clock.advance(FEED_FRESH_TTL - 1);
    const cached = await repo.loadChannelFeed('UC-a');
    expect(cached.ok).toBe(true);
    if (!cached.ok) return;
    expect(cached.value.fromCache).toBe(true);
    expect(cached.value.items).toHaveLength(CHANNEL_BATCH_SIZE);
    expect(calls.listVideos).toHaveLength(1);
    const forced = await repo.loadChannelFeed('UC-a', { force: true });
    expect(forced.ok && forced.value.fromCache).toBe(false);
    expect(calls.listVideos).toHaveLength(2);
  });

  it('marks short channels exhausted and derives it from the cache', async () => {
    const { repo, calls } = makeRepo({
      async listVideos(channelId) {
        return ok(Array.from({ length: 5 }, (_, index) => summary(index, channelId)));
      },
    });
    const result = await repo.loadChannelFeed('UC-a');
    expect(result.ok && result.value.exhausted).toBe(true);
    expect(result.ok && result.value.items).toHaveLength(5);
    const again = await repo.loadChannelFeed('UC-a');
    expect(again.ok && again.value.exhausted).toBe(true);
    expect(calls.listVideos).toHaveLength(1);
  });

  it('drains the buffer on loadMoreChannel without refetching', async () => {
    const { repo, calls } = makeRepo();
    await repo.loadChannelFeed('UC-a');
    const more = await repo.loadMoreChannel('UC-a');
    expect(more.ok).toBe(true);
    if (!more.ok) return;
    expect(more.value.items).toHaveLength(CHANNEL_BATCH_SIZE);
    expect(more.value.buffer).toHaveLength(0);
    expect(more.value.exhausted).toBe(false);
    expect(calls.listVideos).toHaveLength(1);
  });

  it('refetches on loadMoreChannel when the buffer is empty and appends fresh items', async () => {
    let round = 0;
    const { repo, calls } = makeRepo({
      async listVideos(channelId) {
        round += 1;
        const base = round === 1 ? 0 : 40;
        return ok(Array.from({ length: 40 }, (_, index) => summary(base + index, channelId)));
      },
    });
    await repo.loadChannelFeed('UC-a');
    await repo.loadMoreChannel('UC-a');
    const more = await repo.loadMoreChannel('UC-a');
    expect(more.ok).toBe(true);
    if (!more.ok) return;
    expect(calls.listVideos).toHaveLength(2);
    expect(calls.listVideos[1].options?.force).toBe(true);
    expect(more.value.items.map((item) => item.videoId)).toEqual(
      Array.from({ length: CHANNEL_BATCH_SIZE }, (_, index) => `v${79 - index}`),
    );
    expect(more.value.buffer).toHaveLength(CHANNEL_BATCH_SIZE);
    expect(more.value.exhausted).toBe(false);
  });

  it('marks the channel exhausted when a refetch yields no new items', async () => {
    const { repo, calls } = makeRepo({
      async listVideos(channelId) {
        return ok(Array.from({ length: 40 }, (_, index) => summary(index, channelId)));
      },
    });
    await repo.loadChannelFeed('UC-a');
    await repo.loadMoreChannel('UC-a');
    const more = await repo.loadMoreChannel('UC-a');
    expect(more.ok).toBe(true);
    if (!more.ok) return;
    expect(more.value.items).toEqual([]);
    expect(more.value.exhausted).toBe(true);
    const again = await repo.loadMoreChannel('UC-a');
    expect(again.ok && again.value.exhausted).toBe(true);
    expect(calls.listVideos).toHaveLength(2);
  });

  it('loads the channel feed when loadMoreChannel has no state yet', async () => {
    const { repo, calls } = makeRepo();
    const more = await repo.loadMoreChannel('UC-a');
    expect(more.ok).toBe(true);
    expect(calls.listVideos).toHaveLength(1);
  });

  it('surfaces channel fetch errors on load and load more', async () => {
    let fail = false;
    const { repo } = makeRepo({
      async listVideos(channelId) {
        if (fail) return err(AppError.network('channel down'));
        return ok(Array.from({ length: 40 }, (_, index) => summary(index, channelId)));
      },
    });
    await repo.loadChannelFeed('UC-a');
    await repo.loadMoreChannel('UC-a');
    fail = true;
    const failedMore = await repo.loadMoreChannel('UC-a');
    expect(failedMore.ok).toBe(false);
    const failedLoad = await repo.loadChannelFeed('UC-b', { force: true });
    expect(failedLoad.ok).toBe(false);
    expect(repo.getState().status).toBe('error');
  });
});

describe('library/FeedRepository podcast, watching and cache', () => {
  it('filters the home pool down to podcast episodes', async () => {
    const { repo } = makeRepo({
      async listFeed() {
        return ok([
          summary(1, 'UC-a', { isShort: false, duration: 1800 }),
          summary(2, 'UC-a', { isShort: true, duration: 1800 }),
          summary(3, 'UC-a', { isShort: false, duration: 900 }),
        ]);
      },
    });
    const result = await repo.loadPodcastFeed({ channelIds: ['UC-a'] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((item) => item.videoId)).toEqual(['v3', 'v1']);
    const failed = await makeRepo({
      async listFeed() {
        return err(AppError.network('offline'));
      },
    }).repo.loadPodcastFeed({ channelIds: ['UC-a'] });
    expect(failed.ok).toBe(false);
  });

  it('derives watching items from history, the pool and subscriptions', async () => {
    const { repo } = makeRepo({
      async listFeed() {
        return ok([
          {
            ...summary(1, 'UC-a'),
            channelAvatar: 'https://img/a.jpg',
          },
        ]);
      },
    });
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    const history: HistoryItem[] = [
      {
        videoId: 'v1',
        title: 'Watched',
        author: 'Channel UC-a',
        savedAt: 1,
        lastWatchedAt: 2,
        progress: 0.5,
        resumeAt: 10,
        duration: 100,
      },
      {
        videoId: 'v2',
        title: 'Finished',
        author: 'Unknown',
        savedAt: 1,
        lastWatchedAt: 3,
        progress: 1,
        resumeAt: 100,
        duration: 100,
      },
    ];
    const subscriptions: Subscription[] = [
      { channelId: 'UC-a', title: 'Channel UC-a', avatar: 'https://img/sub.jpg', addedAt: 1 },
    ];
    const items = repo.watchingItems(history, subscriptions);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      videoId: 'v1',
      title: 'Watched',
      channelId: 'UC-a',
      channelAvatar: 'https://img/a.jpg',
      duration: 100,
    });
  });

  it('clears home and channel caches and resets state', async () => {
    const { repo, kv } = makeRepo();
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    await repo.loadChannelFeed('UC-a');
    expect(Object.keys(kv.snapshot()).sort()).toEqual(
      [`${CHANNEL_FIRST_CACHE_PREFIX}UC-a`, homePoolCacheKey(['UC-a'])].sort(),
    );
    const cleared = await repo.clearCache();
    expect(cleared.ok).toBe(true);
    expect(Object.keys(kv.snapshot())).toEqual([]);
    expect(repo.getState()).toEqual({
      status: 'idle',
      error: undefined,
      updatedAt: 0,
      poolSize: 0,
    });
  });

  it('clears every cached home pool key for prior subscription sets', async () => {
    const { repo, kv } = makeRepo();
    await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    await repo.loadHomeFeed({ channelIds: ['UC-b', 'UC-c'] });
    const homeKeysBefore = Object.keys(kv.snapshot()).filter((key) =>
      key.startsWith(HOME_POOL_CACHE_KEY),
    );
    expect(homeKeysBefore).toHaveLength(2);
    await repo.clearCache();
    expect(Object.keys(kv.snapshot()).filter((key) => key.startsWith(HOME_POOL_CACHE_KEY))).toEqual(
      [],
    );
  });

  it('tolerates cache read and write failures', async () => {
    const kv = createMemoryKeyValueStore();
    kv.get = async () => {
      throw new Error('read failed');
    };
    const { source } = makeSource();
    const repo = createFeedRepository({
      kv,
      channelSource: source,
      clock: createManualClock(1000),
      logger: createLogger({ sink: () => undefined }),
    });
    const result = await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fromCache).toBe(false);
    expect(result.value.items).toHaveLength(HOME_FIRST_BATCH);

    kv.failWrites(new Error('disk full'));
    const channel = await repo.loadChannelFeed('UC-a');
    expect(channel.ok).toBe(true);
    const home = await repo.loadHomeFeed({ channelIds: ['UC-a'], force: true });
    expect(home.ok).toBe(true);
  });

  it('returns a storage error when clearing the cache fails', async () => {
    const kv = createMemoryKeyValueStore();
    kv.keys = async () => ['feed:home-pool'];
    kv.delete = async () => {
      throw new Error('delete failed');
    };
    const { source } = makeSource();
    const repo = createFeedRepository({
      kv,
      channelSource: source,
      clock: createManualClock(1000),
      logger: createLogger({ sink: () => undefined }),
    });
    const cleared = await repo.clearCache();
    expect(cleared.ok).toBe(false);
    if (!cleared.ok) expect(cleared.error.kind).toBe('storage');
  });

  it('normalizes cached items and skips malformed entries', async () => {
    const kv = createMemoryKeyValueStore({
      [homePoolCacheKey(['UC-a'])]: {
        updatedAt: 9_000,
        items: [
          { videoId: 'v1', title: 'Cached', channelId: 'UC-a', channelTitle: 'A', published: 1 },
          { videoId: '', title: 'No id' },
          'junk',
        ],
      },
    });
    const { source } = makeSource();
    const repo = createFeedRepository({
      kv,
      channelSource: source,
      clock: createManualClock(10_000),
    });
    const result = await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fromCache).toBe(true);
    expect(result.value.pool).toHaveLength(1);
    expect(result.value.pool[0]).toMatchObject({
      videoId: 'v1',
      title: 'Cached',
      thumbnail: 'https://i.ytimg.com/vi/v1/hqdefault.jpg',
    });
  });

  it('ignores malformed cache payloads', async () => {
    const kv = createMemoryKeyValueStore({ [homePoolCacheKey(['UC-a'])]: 'garbage' });
    const { source, calls } = makeSource();
    const repo = createFeedRepository({
      kv,
      channelSource: source,
      clock: createManualClock(10_000),
    });
    const result = await repo.loadHomeFeed({ channelIds: ['UC-a'] });
    expect(result.ok && result.value.fromCache).toBe(false);
    expect(calls.listFeed).toHaveLength(1);
  });
});
