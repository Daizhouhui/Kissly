import { createManualClock } from '../../foundation/clock';
import { createMemoryKeyValueStore } from '../../foundation/kv';
import { MemorySubtitleFileSystem } from '../fileSystem';
import {
  SUBTITLE_CACHE_PREFIX,
  SUBTITLE_CACHE_TTL_MS,
  SubtitleCache,
  cacheSubtitleFileKey,
} from '../cache';
import type { RawCue } from '../../youtube/types';

const cues: RawCue[] = [
  { start: 0, end: 2, text: 'Hello' },
  { start: 2, end: 4, text: 'World' },
];

function setup(ttlMs?: number) {
  const kv = createMemoryKeyValueStore();
  const files = new MemorySubtitleFileSystem();
  const clock = createManualClock(1000);
  const cache = new SubtitleCache({
    kv,
    files,
    clock,
    ttlMs: ttlMs ?? SUBTITLE_CACHE_TTL_MS,
  });
  return { kv, files, clock, cache };
}

describe('SubtitleCache', () => {
  it('saves cues to disk and loads a working store', async () => {
    const { kv, files, cache } = setup();
    await cache.save('vid', 'en', cues, 'en:manual');
    expect(await files.exists(cacheSubtitleFileKey('vid', 'en'))).toBe(true);
    expect(await kv.get(`${SUBTITLE_CACHE_PREFIX}vid:en`)).toMatchObject({
      videoId: 'vid',
      languageCode: 'en',
      trackKey: 'en:manual',
      count: 2,
      createdAt: 1000,
    });
    const loaded = await cache.load('vid', 'en');
    expect(loaded).not.toBeNull();
    if (!loaded) return;
    expect(loaded.meta.trackKey).toBe('en:manual');
    expect(loaded.store.size).toBe(2);
    expect((await loaded.store.windowAt(1)).map((cue) => cue.text)).toEqual(['Hello', 'World']);
    await loaded.store.close();
  });

  it('ignores empty cue lists and empty track keys', async () => {
    const { kv, cache } = setup();
    await cache.save('vid', 'en', [], 'en:manual');
    await cache.save('vid', 'en', cues, '');
    expect(await kv.keys(SUBTITLE_CACHE_PREFIX)).toEqual([]);
    expect(await cache.load('vid', 'en')).toBeNull();
  });

  it('expires entries after the TTL and removes their files', async () => {
    const { kv, files, clock, cache } = setup(500);
    await cache.save('vid', 'en', cues, 'en:manual');
    clock.advance(501);
    expect(await cache.load('vid', 'en')).toBeNull();
    expect(await kv.keys(SUBTITLE_CACHE_PREFIX)).toEqual([]);
    expect(await files.exists(cacheSubtitleFileKey('vid', 'en'))).toBe(false);
  });

  it('drops metadata when the subtitle file disappeared', async () => {
    const { kv, files, cache } = setup();
    await cache.save('vid', 'en', cues, 'en:manual');
    await files.delete(cacheSubtitleFileKey('vid', 'en'));
    expect(await cache.load('vid', 'en')).toBeNull();
    expect(await kv.keys(SUBTITLE_CACHE_PREFIX)).toEqual([]);
  });

  it('ignores corrupt metadata', async () => {
    const { kv, cache } = setup();
    await kv.set(`${SUBTITLE_CACHE_PREFIX}vid:en`, { nonsense: true });
    expect(await cache.load('vid', 'en')).toBeNull();
  });

  it('removes one entry and clears all entries', async () => {
    const { kv, files, cache } = setup();
    await cache.save('vid', 'en', cues, 'en:manual');
    await cache.save('vid', 'zh', cues, 'zh:auto');
    await cache.remove('vid', 'en');
    expect(await files.exists(cacheSubtitleFileKey('vid', 'en'))).toBe(false);
    expect(await cache.load('vid', 'en')).toBeNull();
    expect(await cache.load('vid', 'zh')).not.toBeNull();
    await cache.clear();
    expect(await kv.keys(SUBTITLE_CACHE_PREFIX)).toEqual([]);
    expect(await files.exists(cacheSubtitleFileKey('vid', 'zh'))).toBe(false);
    expect(await cache.load('vid', 'zh')).toBeNull();
  });

  it('records cleanup failures instead of silently swallowing them', async () => {
    const { files, cache } = setup();
    await cache.save('vid', 'en', cues, 'en:manual');
    files.delete = async () => {
      throw new Error('disk busy');
    };
    await cache.remove('vid', 'en');
    expect(cache.lastCleanupFailure()).toBeInstanceOf(Error);
  });
});
