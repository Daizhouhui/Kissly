import { createMemoryKeyValueStore } from '../../foundation/kv';
import {
  clearChannelVideoCache,
  loadChannelFirstPage,
  peekChannelVideoPage,
  saveChannelFirstPage,
  type ChannelVideoPage,
} from '../channelVideos';
import { CHANNEL_FIRST_CACHE_PREFIX, FEED_STORE_TTL } from '../constants';

function makePage(title: string, continuation?: string): ChannelVideoPage {
  return {
    items: [
      {
        videoId: `v-${title}`,
        title,
        channelId: 'UC-a',
        channelTitle: 'Chan',
        published: 1000,
        thumbnail: 'http://example.test/thumb',
      },
    ],
    continuation,
  };
}

describe('channelVideos persisted first-page cache (A-11)', () => {
  beforeEach(() => {
    clearChannelVideoCache();
  });

  it('round-trips a first page through the injected KV store and warms the memory cache', async () => {
    const kv = createMemoryKeyValueStore();
    const page = makePage('Alpha', 'cont-1');

    await saveChannelFirstPage('UC-a', page, kv);
    const loaded = await loadChannelFirstPage('UC-a', kv);

    expect(loaded).toEqual(page);
    expect(peekChannelVideoPage('UC-a')).toEqual(page);
    expect(await kv.keys(CHANNEL_FIRST_CACHE_PREFIX)).toEqual([
      `${CHANNEL_FIRST_CACHE_PREFIX}UC-a`,
    ]);
  });

  it('returns null for a missing entry', async () => {
    const kv = createMemoryKeyValueStore();
    await expect(loadChannelFirstPage('UC-missing', kv)).resolves.toBeNull();
  });

  it('treats a malformed/at-less entry as a miss', async () => {
    const kv = createMemoryKeyValueStore({
      [`${CHANNEL_FIRST_CACHE_PREFIX}UC-bad`]: '{oops',
    });
    await expect(loadChannelFirstPage('UC-bad', kv)).resolves.toBeNull();
  });

  it('evicts an expired entry and deletes the stale persisted key', async () => {
    const kv = createMemoryKeyValueStore();
    const staleKey = `${CHANNEL_FIRST_CACHE_PREFIX}UC-old`;
    await kv.set(staleKey, {
      at: Date.now() - FEED_STORE_TTL - 1,
      value: makePage('Stale'),
    });

    await expect(loadChannelFirstPage('UC-old', kv)).resolves.toBeNull();
    expect(await kv.keys(CHANNEL_FIRST_CACHE_PREFIX)).toEqual([]);
  });

  it('does not persist an empty item list', async () => {
    const kv = createMemoryKeyValueStore();
    await saveChannelFirstPage('UC-empty', { items: [] }, kv);
    expect(await kv.keys(CHANNEL_FIRST_CACHE_PREFIX)).toEqual([]);
  });
});
