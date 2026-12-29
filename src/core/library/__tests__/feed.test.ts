import {
  buildFeedRows,
  buildWatchingItems,
  CACHE_CATEGORIES,
  CHANNEL_BATCH_SIZE,
  continueListeningList,
  favoriteToVideoItem,
  feedFooterState,
  feedRowSignature,
  filterPodcastByChannel,
  GLOBAL_CACHE_PREFIXES,
  hasMoreFeed,
  highResolutionThumbnail,
  historyToVideoItem,
  HOME_FIRST_BATCH,
  HOME_POOL_LIMIT,
  HOME_REQUEST_TIMEOUT_MS,
  indexHistoryById,
  indexSubscriptionsByTitle,
  indexVideoPool,
  isChannelExhausted,
  isPodcastEpisode,
  mergeChannelItems,
  mergeHomePool,
  PODCAST_MIN_DURATION_SECONDS,
  podcastChannelOptions,
  resolveTitleTranslationState,
  selectVisibleItems,
  selectWatchingEntries,
  shouldStopAutoPagination,
  shouldTranslateTitles,
  takeChannelBatch,
  uniqueVideoItems,
  videoThumbnailCandidates,
  type HistoryItem,
  type Subscription,
  type VideoItem,
} from '../index';

function video(index: number, channelId = 'UC-test', published = index): VideoItem {
  return {
    videoId: `v${index}`,
    title: `Video ${index}`,
    channelId,
    channelTitle: 'Test channel',
    published: 1_700_000_000_000 + published,
    thumbnail: `https://i.ytimg.com/vi/v${index}/hqdefault.jpg`,
  };
}

describe('library/feedPolicy', () => {
  it('stops auto pagination when no progress is possible', () => {
    expect(shouldStopAutoPagination({ attempts: 3, failures: 3, grew: false, anyLive: true })).toBe(
      true,
    );
    expect(shouldStopAutoPagination({ attempts: 3, failures: 1, grew: false, anyLive: true })).toBe(
      true,
    );
    expect(shouldStopAutoPagination({ attempts: 2, failures: 0, grew: false, anyLive: true })).toBe(
      false,
    );
    expect(
      shouldStopAutoPagination({ attempts: 2, failures: 0, grew: false, anyLive: false }),
    ).toBe(true);
    expect(shouldStopAutoPagination({ attempts: 2, failures: 1, grew: true, anyLive: true })).toBe(
      false,
    );
  });

  it('treats RSS as retryable and innertube without continuation as exhausted', () => {
    expect(isChannelExhausted('innertube', undefined)).toBe(true);
    expect(isChannelExhausted('innertube', 'token')).toBe(false);
    expect(isChannelExhausted('rss', undefined)).toBe(false);
  });

  it('keeps home pagination alive while unshown or live items remain', () => {
    expect(
      hasMoreFeed({ visibleCount: 12, poolLength: 2000, poolLimit: 2000, hasLiveChannel: false }),
    ).toBe(true);
    expect(
      hasMoreFeed({ visibleCount: 2000, poolLength: 2000, poolLimit: 2000, hasLiveChannel: true }),
    ).toBe(false);
    expect(
      hasMoreFeed({ visibleCount: 12, poolLength: 12, poolLimit: 2000, hasLiveChannel: true }),
    ).toBe(true);
  });

  it('resolves title translation state from switch and mode', () => {
    expect(
      resolveTitleTranslationState({ translateTitles: true, titleTranslationMode: 'bilingual' }),
    ).toEqual({ effective: true, mode: 'bilingual', labelKey: 'bilingual' });
    expect(
      resolveTitleTranslationState({ translateTitles: true, titleTranslationMode: 'translation' }),
    ).toEqual({ effective: true, mode: 'translation', labelKey: 'translation' });
    expect(
      resolveTitleTranslationState({ translateTitles: false, titleTranslationMode: 'bilingual' }),
    ).toEqual({ effective: false, mode: 'bilingual', labelKey: 'none' });
    expect(
      resolveTitleTranslationState({ translateTitles: true, titleTranslationMode: 'none' }),
    ).toEqual({ effective: false, mode: 'none', labelKey: 'none' });
    expect(
      resolveTitleTranslationState({ translateTitles: true, titleTranslationMode: 'weird' }),
    ).toEqual({ effective: true, mode: 'bilingual', labelKey: 'bilingual' });
    expect(
      shouldTranslateTitles({ translateTitles: false, titleTranslationMode: 'bilingual' }),
    ).toBe(false);
    expect(shouldTranslateTitles({ translateTitles: true, titleTranslationMode: 'none' })).toBe(
      false,
    );
    expect(
      shouldTranslateTitles({ translateTitles: true, titleTranslationMode: 'bilingual' }),
    ).toBe(true);
  });

  it('derives the three footer states', () => {
    expect(feedFooterState({ watching: false, moreIssue: false, hasMore: true })).toBe(
      'loading-more',
    );
    expect(feedFooterState({ watching: false, moreIssue: false, hasMore: false })).toBe('end');
    expect(feedFooterState({ watching: false, moreIssue: true, hasMore: true })).toBe(
      'page-failed',
    );
    expect(feedFooterState({ watching: false, moreIssue: true, hasMore: true })).not.toBe('end');
    for (const moreIssue of [true, false]) {
      for (const hasMore of [true, false]) {
        expect(feedFooterState({ watching: true, moreIssue, hasMore })).toBe('end');
      }
    }
  });
});

describe('library/feedBatches', () => {
  it('matches the loading spec constants', () => {
    expect(CHANNEL_BATCH_SIZE).toBe(20);
    expect(HOME_POOL_LIMIT).toBe(2000);
    expect(HOME_FIRST_BATCH).toBe(8);
    expect(HOME_REQUEST_TIMEOUT_MS).toBe(20_000);
  });

  it('caps the home pool, dedupes and keeps newest first', () => {
    const incoming = Array.from({ length: HOME_POOL_LIMIT + 100 }, (_, index) => video(index));
    const pool = mergeHomePool([], incoming, HOME_POOL_LIMIT);
    expect(pool).toHaveLength(HOME_POOL_LIMIT);
    expect(pool[0].videoId).toBe(`v${HOME_POOL_LIMIT + 99}`);
    expect(pool.at(-1)?.videoId).toBe('v100');

    const merged = mergeHomePool(
      [video(3), video(2)],
      [video(2), video(5), video(4)],
      HOME_POOL_LIMIT,
    );
    expect(merged.map((item) => item.videoId)).toEqual(['v5', 'v4', 'v3', 'v2']);
    expect(uniqueVideoItems([video(1), video(1), video(2)]).map((item) => item.videoId)).toEqual([
      'v2',
      'v1',
    ]);
  });

  it('exposes channel batches without dropping buffered items', () => {
    const source = Array.from({ length: 45 }, (_, index) => video(index));
    const { batch, rest } = takeChannelBatch(source, CHANNEL_BATCH_SIZE);
    expect(batch).toHaveLength(20);
    expect(rest).toHaveLength(25);
    expect(new Set([...batch, ...rest].map((item) => item.videoId)).size).toBe(45);
    const next = takeChannelBatch(rest, CHANNEL_BATCH_SIZE);
    expect(next.batch).toHaveLength(20);
    expect(next.rest).toHaveLength(5);

    const firstPage = Array.from({ length: 30 }, (_, index) =>
      video(index, 'UC-test', 1000 - index),
    );
    const first = takeChannelBatch(firstPage, CHANNEL_BATCH_SIZE);
    expect(first.rest.map((item) => item.videoId)).toEqual(
      Array.from({ length: 10 }, (_, index) => `v${index + 20}`),
    );
    const continuation = Array.from({ length: 30 }, (_, index) =>
      video(index + 30, 'UC-test', 1000 - (index + 30)),
    );
    const buffer = uniqueVideoItems([...first.rest, ...continuation]);
    const second = takeChannelBatch(buffer, CHANNEL_BATCH_SIZE);
    const ids = second.batch.map((item) => item.videoId);
    for (let index = 20; index <= 29; index += 1) expect(ids).toContain(`v${index}`);

    const merged = mergeChannelItems([video(1), video(2)], [video(2), video(3)]);
    expect(merged.map((item) => item.videoId)).toEqual(['v3', 'v2', 'v1']);
  });
});

describe('library/feedSelectors', () => {
  const history: HistoryItem[] = [
    {
      videoId: 'v1',
      title: 'History 1',
      author: 'Channel A',
      savedAt: 100,
      lastWatchedAt: 200,
      progress: 0.5,
      resumeAt: 50,
      duration: 100,
    },
    {
      videoId: 'v2',
      title: 'History 2',
      author: 'Unknown',
      savedAt: 100,
      lastWatchedAt: 300,
      progress: 1,
      resumeAt: 100,
      duration: 100,
    },
  ];
  const subscriptions: Subscription[] = [
    { channelId: 'UC-a', title: 'Channel A', avatar: 'https://img/a.jpg', addedAt: 1 },
  ];

  it('indexes history, pool and subscriptions', () => {
    expect(indexHistoryById(history).get('v1')?.title).toBe('History 1');
    expect(indexVideoPool([video(1)]).get('v1')?.title).toBe('Video 1');
    expect(indexSubscriptionsByTitle(subscriptions).get('Channel A')?.channelId).toBe('UC-a');
    expect(selectWatchingEntries(history).map((item) => item.videoId)).toEqual(['v1']);
  });

  it('builds watching items enriched from pool and subscriptions', () => {
    const pool = indexVideoPool([
      {
        ...video(1),
        videoId: 'v1',
        channelId: 'UC-a',
        channelTitle: 'Channel A',
        channelAvatar: 'https://img/pool.jpg',
        duration: 120,
      },
    ]);
    const items = buildWatchingItems(
      selectWatchingEntries(history),
      pool,
      indexSubscriptionsByTitle(subscriptions),
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      videoId: 'v1',
      title: 'History 1',
      channelId: 'UC-a',
      channelTitle: 'Channel A',
      channelAvatar: 'https://img/pool.jpg',
      duration: 100,
    });

    const fromPool = buildWatchingItems(
      [
        {
          videoId: 'v1',
          title: 'History 1',
          author: 'Channel A',
          savedAt: 100,
          lastWatchedAt: 200,
          progress: 0.5,
        },
      ],
      pool,
      new Map(),
    );
    expect(fromPool[0]).toMatchObject({
      channelId: 'UC-a',
      channelTitle: 'Channel A',
      duration: 120,
    });

    const unknown = buildWatchingItems(
      [
        {
          videoId: 'v9',
          title: '',
          author: '',
          savedAt: 1,
          lastWatchedAt: 2,
          progress: 0.5,
        },
      ],
      new Map(),
      new Map(),
    );
    expect(unknown[0]).toMatchObject({
      title: 'v9',
      channelTitle: '',
      thumbnail: 'https://i.ytimg.com/vi/v9/hqdefault.jpg',
    });
  });

  it('selects visible items and builds rows with stable signatures', () => {
    const items = [video(1), video(2), video(3)];
    const watching = [video(9)];
    expect(selectVisibleItems('all', items, watching)).toBe(items);
    expect(selectVisibleItems('watching', items, watching)).toBe(watching);
    const listRows = buildFeedRows(items, 'list');
    expect(listRows.map((row) => row.items.length)).toEqual([1, 1, 1]);
    const gridRows = buildFeedRows(items, 'grid');
    expect(gridRows.map((row) => row.items.map((item) => item.videoId))).toEqual([
      ['v1', 'v2'],
      ['v3'],
    ]);
    expect(gridRows[0].key).toBe('v1|v2');
    expect(feedRowSignature(gridRows)).toBe('v1|v2\nv3');
    expect(buildFeedRows(items, 'large').every((row) => row.items.length === 1)).toBe(true);
  });
});

describe('library/podcastPolicy', () => {
  it('filters long-form episodes and continue listening', () => {
    expect(PODCAST_MIN_DURATION_SECONDS).toBe(720);
    expect(isPodcastEpisode({ isShort: false, duration: 720 })).toBe(true);
    expect(isPodcastEpisode({ isShort: true, duration: 3600 })).toBe(false);
    expect(isPodcastEpisode({ duration: 719 })).toBe(false);
    const history = [
      {
        videoId: 'a',
        title: 'A',
        author: '',
        savedAt: 1,
        lastWatchedAt: 2,
        progress: 0.2,
        resumeAt: 600,
        duration: 3600,
      },
      {
        videoId: 'b',
        title: 'B',
        author: '',
        savedAt: 1,
        lastWatchedAt: 3,
        progress: 0.9,
        resumeAt: 3599,
        duration: 3600,
      },
      {
        videoId: 'c',
        title: 'C',
        author: '',
        savedAt: 1,
        lastWatchedAt: 4,
        progress: 0.3,
        resumeAt: 100,
        duration: 300,
      },
    ];
    expect(continueListeningList(history).map((item) => item.videoId)).toEqual(['a']);
  });

  it('derives channel options and filters by channel', () => {
    const options = podcastChannelOptions([
      { channelId: 'c1', channelTitle: 'One' },
      { channelId: 'c2', channelTitle: 'Two' },
      { channelId: 'c1', channelTitle: 'One' },
      { channelId: '', channelTitle: '' },
      { channelTitle: 'Title only' },
    ]);
    expect(options).toEqual([
      { id: 'c1', title: 'One' },
      { id: 'c2', title: 'Two' },
      { id: 'Title only', title: 'Title only' },
    ]);
    const items = [{ channelId: 'c1' }, { channelId: 'c2' }];
    expect(filterPodcastByChannel(items, null)).toBe(items);
    expect(filterPodcastByChannel(items, 'c2')).toEqual([{ channelId: 'c2' }]);
  });
});

describe('library/videoAdapters & thumbnails & cacheKeys', () => {
  it('converts history and favorites to video items', () => {
    const history = historyToVideoItem({
      videoId: 'v1',
      title: 'T',
      author: '',
      savedAt: 10,
      lastWatchedAt: 20,
      progress: 0.5,
    });
    expect(history).toMatchObject({
      videoId: 'v1',
      channelTitle: 'YouTube',
      published: 20,
      thumbnail: 'https://i.ytimg.com/vi/v1/hqdefault.jpg',
    });
    const favorite = favoriteToVideoItem({
      videoId: 'v2',
      title: 'F',
      author: 'Author',
      thumbnail: 'https://img/f.jpg',
      savedAt: 30,
      duration: 60,
    });
    expect(favorite).toMatchObject({
      videoId: 'v2',
      channelTitle: 'Author',
      published: 30,
      thumbnail: 'https://img/f.jpg',
      duration: 60,
    });
  });

  it('orders thumbnail candidates by quality with cache busting', () => {
    const low = 'https://i.ytimg.com/vi/abc123/hqdefault.jpg';
    expect(videoThumbnailCandidates('abc123', low)).toEqual([
      'https://i.ytimg.com/vi/abc123/maxresdefault.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc123/hq720.jpg?kissly_thumb=v2',
      low,
    ]);
    expect(highResolutionThumbnail('abc123', low)).toBe(
      'https://i.ytimg.com/vi/abc123/maxresdefault.jpg?kissly_thumb=v2',
    );
    const signed = 'https://i.ytimg.com/vi/abc123/hq720.jpg?sqp=xyz&rs=abc';
    expect(videoThumbnailCandidates('abc123', signed)).toEqual([
      'https://i.ytimg.com/vi/abc123/maxresdefault.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc123/hq720.jpg?kissly_thumb=v2',
      signed,
      'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
    ]);
    expect(videoThumbnailCandidates('abc123')).toEqual([
      'https://i.ytimg.com/vi/abc123/maxresdefault.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc123/hq720.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
    ]);
    expect(videoThumbnailCandidates('', '')).toEqual([]);
    const custom = 'https://example.com/poster.jpg';
    expect(videoThumbnailCandidates('abc123', custom)).toEqual([
      custom,
      'https://i.ytimg.com/vi/abc123/maxresdefault.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc123/hq720.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
    ]);
    expect(highResolutionThumbnail('', custom)).toBe(custom);
  });

  it('derives global cache prefixes from categories and never targets user data', () => {
    const derived = [...new Set(CACHE_CATEGORIES.flatMap((category) => category.prefixes))];
    expect([...GLOBAL_CACHE_PREFIXES]).toEqual(derived);
    for (const category of CACHE_CATEGORIES) {
      expect(category.labelKey).toMatch(/^cache\.cat\./);
    }
    for (const prefix of [
      'captions:',
      'cues:',
      'feed:',
      'channel:first:',
      'title-cache',
      'video-meta:',
    ]) {
      expect(GLOBAL_CACHE_PREFIXES).toContain(prefix);
    }
    for (const prefix of ['app', 'history', 'favorites', 'subscriptions', 'settings', 'webdav']) {
      expect(GLOBAL_CACHE_PREFIXES).not.toContain(prefix);
    }
  });
});
