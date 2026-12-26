import { createManualClock } from '../../foundation/clock';
import { createMemoryKeyValueStore, type KeyValueStore } from '../../foundation/kv';
import { createLogBuffer, createLogger } from '../../foundation/log';
import {
  createVideoInfoCache,
  normalizeVideoInfo,
  VIDEO_INFO_TTL_MS,
  videoInfoFromMeta,
  videoMetaCacheKey,
} from '../videoMetaCache';
import type { VideoMeta } from '../types';

const meta: VideoMeta = {
  videoId: 'abc123',
  title: 'A video',
  author: 'A channel',
  channelId: 'channel-1',
  lengthSeconds: 3600,
  thumbnail: 'https://example.com/thumb.jpg',
  captionTracks: [],
};

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe('youtube-data video info cache (legacy oracle)', () => {
  it('keeps stable fields only', () => {
    const info = videoInfoFromMeta(meta);
    expect(info).toEqual({
      videoId: 'abc123',
      title: 'A video',
      author: 'A channel',
      channelId: 'channel-1',
      lengthSeconds: 3600,
      thumbnail: 'https://example.com/thumb.jpg',
    });
    expect('captionTracks' in info).toBe(false);
  });

  it('fills missing optional fields', () => {
    const info = videoInfoFromMeta({
      videoId: 'abc123',
      title: 'A video',
      author: '',
      lengthSeconds: 0,
      thumbnail: '',
    });
    expect(info.channelId).toBeUndefined();
    expect(info.lengthSeconds).toBe(0);
  });

  it('rejects malformed cached values', () => {
    expect(normalizeVideoInfo(null)).toBeNull();
    expect(normalizeVideoInfo({ title: 'missing id' })).toBeNull();
    expect(normalizeVideoInfo({ videoId: 42 })).toBeNull();
  });

  it('keeps the seven-day TTL and legacy cache key', () => {
    expect(VIDEO_INFO_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(videoMetaCacheKey('abc123')).toBe('video-meta:abc123');
  });
});

describe('youtube-data video info cache store', () => {
  it('saves and loads entries with the legacy timed payload shape', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createVideoInfoCache({ kv, clock });
    expect(await cache.save('abc123', meta)).toEqual({ ok: true, value: undefined });
    expect(kv.snapshot()['video-meta:abc123']).toEqual({
      at: 1000,
      value: videoInfoFromMeta(meta),
    });
    const loaded = await cache.load('abc123');
    expect(loaded).toEqual({ ok: true, value: videoInfoFromMeta(meta) });
  });

  it('returns null for missing, malformed or mismatched entries', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore({
      'video-meta:missing': undefined,
      'video-meta:bad': { at: 1000, value: { title: 'no id' } },
      'video-meta:other': { at: 1000, value: videoInfoFromMeta(meta) },
    });
    const cache = createVideoInfoCache({ kv, clock });
    expect(await cache.load('missing')).toEqual({ ok: true, value: null });
    expect(await cache.load('bad')).toEqual({ ok: true, value: null });
    expect(await cache.load('other')).toEqual({ ok: true, value: null });
    expect(await cache.load('   ')).toEqual({ ok: true, value: null });
  });

  it('deletes expired entries and returns null', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createVideoInfoCache({ kv, clock });
    await cache.save('abc123', meta);
    clock.advance(VIDEO_INFO_TTL_MS + 1);
    expect(await cache.load('abc123')).toEqual({ ok: true, value: null });
    await flush();
    expect(kv.snapshot()['video-meta:abc123']).toBeUndefined();
  });

  it('rejects an empty video id on save and removes entries', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createVideoInfoCache({ kv, clock });
    const invalid = await cache.save('   ', meta);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error.code).toBe('invalid_video_id');
    await cache.save('abc123', meta);
    expect(await cache.remove('abc123')).toEqual({ ok: true, value: undefined });
    expect(kv.snapshot()['video-meta:abc123']).toBeUndefined();
  });

  it('logs and returns storage errors on read and write failures', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const buffer = createLogBuffer(50);
    const logger = createLogger({ scope: 'video-meta-test', minLevel: 'debug', buffer });
    const cache = createVideoInfoCache({ kv, clock, logger });
    kv.failWrites(new Error('disk full'));
    const write = await cache.save('abc123', meta);
    expect(write.ok).toBe(false);
    if (!write.ok) expect(write.error.kind).toBe('storage');
    expect(
      buffer.entries().some((entry) => entry.message === 'video meta cache write failed'),
    ).toBe(true);

    const failingKv: KeyValueStore = {
      ...kv,
      get: async () => {
        throw new Error('read failed');
      },
      delete: async () => {
        throw new Error('delete failed');
      },
    };
    const failingCache = createVideoInfoCache({ kv: failingKv, clock, logger });
    const read = await failingCache.load('abc123');
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.error.kind).toBe('storage');
    const remove = await failingCache.remove('abc123');
    expect(remove.ok).toBe(false);
    expect(buffer.entries().some((entry) => entry.message === 'video meta cache read failed')).toBe(
      true,
    );
  });
});
