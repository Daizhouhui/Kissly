import { createManualClock, createMemoryKeyValueStore } from '../../foundation';
import { createTranslationCache } from '../cache/cache';
import { createTitleCache } from '../cache/titleCache';
import { createTestLogger } from './helpers';

describe('translation cache', () => {
  it('saves and loads timed entries and keeps the legacy payload shape', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTranslationCache({ kv, clock });
    await cache.save('cues:v4:vid', { cues: [], provider: 'google' });
    expect(kv.snapshot()['cues:v4:vid']).toEqual({
      at: 1000,
      value: { cues: [], provider: 'google' },
    });
    const loaded = await cache.loadEntry<{ provider: string }>('cues:v4:vid', 5000);
    expect(loaded).toEqual({ at: 1000, value: { cues: [], provider: 'google' } });
  });

  it('deletes expired entries and returns null', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTranslationCache({ kv, clock });
    await cache.save('key', 'value');
    clock.advance(6000);
    expect(await cache.loadEntry('key', 5000)).toBeNull();
    expect(kv.snapshot()['key']).toBeUndefined();
  });

  it('loads many entries aligned with the requested keys', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTranslationCache({ kv, clock });
    await cache.save('a', 1);
    await cache.save('b', 2);
    const entries = await cache.loadEntriesMany<number>(['a', 'missing', 'b'], 5000);
    expect(entries.map((entry) => entry?.value ?? null)).toEqual([1, null, 2]);
  });

  it('deduplicates saveMany keys and ignores empty keys', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTranslationCache({ kv, clock });
    await cache.saveMany(['a', 'a', '', 'b'], { value: 1 });
    expect(Object.keys(kv.snapshot()).sort()).toEqual(['a', 'b']);
  });

  it('removes keys and clears prefixes', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTranslationCache({ kv, clock });
    await cache.save('cues:v4:a', 1);
    await cache.save('cues:v4:b', 2);
    await cache.save('other', 3);
    expect(await cache.clearPrefix('cues:v4:')).toBe(2);
    expect(Object.keys(kv.snapshot())).toEqual(['other']);
    await cache.remove('other');
    expect(kv.snapshot()).toEqual({});
  });

  it('logs write and read failures without throwing', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const { logger, buffer } = createTestLogger();
    const cache = createTranslationCache({ kv, clock, logger });
    kv.failWrites(new Error('disk full'));
    await expect(cache.save('key', 'value')).resolves.toBeUndefined();
    expect(
      buffer.entries().some((entry) => entry.message === 'translation cache write failed'),
    ).toBe(true);
    kv.clearFailures();
    await cache.save('key', 'value');
    const failingGet = {
      ...kv,
      get: async () => {
        throw new Error('read failed');
      },
    };
    const failingCache = createTranslationCache({ kv: failingGet, clock, logger });
    expect(await failingCache.loadEntry('key', 1000)).toBeNull();
    expect(
      buffer.entries().some((entry) => entry.message === 'translation cache read failed'),
    ).toBe(true);
  });

  it('handles malformed stored entries and delete failures', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore({ bad: { value: 'no timestamp' } });
    const { logger, buffer } = createTestLogger();
    const cache = createTranslationCache({ kv, clock, logger });
    expect(await cache.loadEntry('bad', 1000)).toBeNull();
    const failingDelete = {
      ...kv,
      delete: async () => {
        throw new Error('delete failed');
      },
    };
    const failingCache = createTranslationCache({ kv: failingDelete, clock, logger });
    await failingCache.remove('bad');
    expect(await failingCache.clearPrefix('bad')).toBe(0);
    expect(
      buffer.entries().some((entry) => entry.message === 'translation cache delete failed'),
    ).toBe(true);
  });
});

describe('title cache', () => {
  it('debounces writes and persists only dirty keys', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTitleCache({ kv, clock, saveDelayMs: 1500 });
    await cache.ensureLoaded();
    cache.set('k1', 'A');
    cache.set('k2', 'B');
    expect(kv.snapshot()).toEqual({});
    clock.advance(1000);
    cache.set('k3', 'C');
    clock.advance(1000);
    expect(kv.snapshot()).toEqual({});
    clock.advance(500);
    await Promise.resolve();
    await Promise.resolve();
    expect(kv.snapshot()).toEqual({
      'title-cache:k1': 'A',
      'title-cache:k2': 'B',
      'title-cache:k3': 'C',
    });
    expect(cache.get('k1')).toBe('A');
    expect(cache.size()).toBe(3);
  });

  it('flushes immediately and cancels the pending timer', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTitleCache({ kv, clock });
    await cache.ensureLoaded();
    cache.set('k', 'V');
    await cache.flush();
    expect(kv.snapshot()).toEqual({ 'title-cache:k': 'V' });
    await cache.flush();
    expect(kv.snapshot()).toEqual({ 'title-cache:k': 'V' });
  });

  it('loads existing entries and ignores non-string values', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore({
      'title-cache:a': 'A',
      'title-cache:bad': 42,
      other: 'ignored',
    });
    const cache = createTitleCache({ kv, clock });
    await cache.ensureLoaded();
    expect(cache.get('a')).toBe('A');
    expect(cache.get('bad')).toBeUndefined();
    expect(cache.size()).toBe(1);
  });

  it('trims the oldest entries and deletes them from storage', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTitleCache({ kv, clock, limit: 2, saveDelayMs: 100 });
    await cache.ensureLoaded();
    cache.set('a', '1');
    cache.set('b', '2');
    cache.set('c', '3');
    expect(cache.get('a')).toBeUndefined();
    expect(cache.size()).toBe(2);
    clock.advance(100);
    await Promise.resolve();
    await Promise.resolve();
    expect(kv.snapshot()).toEqual({ 'title-cache:b': '2', 'title-cache:c': '3' });
  });

  it('evicts the least-recently-used entry instead of the first inserted', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTitleCache({ kv, clock, limit: 2, saveDelayMs: 100 });
    await cache.ensureLoaded();
    cache.set('a', '1');
    cache.set('b', '2');
    // Touch b so it refreshes to the most-recently-used tail before c arrives.
    cache.get('b');
    cache.set('c', '3');
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe('2');
    expect(cache.get('c')).toBe('3');
    expect(cache.size()).toBe(2);
  });

  it('resets memory and cancels pending writes', async () => {
    const clock = createManualClock(1000);
    const kv = createMemoryKeyValueStore();
    const cache = createTitleCache({ kv, clock });
    await cache.ensureLoaded();
    cache.set('a', '1');
    cache.reset();
    expect(cache.size()).toBe(0);
    await cache.flush();
    clock.advance(2000);
    await Promise.resolve();
    expect(kv.snapshot()).toEqual({});
    await cache.ensureLoaded();
    cache.set('b', '2');
    await cache.flush();
    expect(kv.snapshot()).toEqual({ 'title-cache:b': '2' });
  });

  it('logs load and write failures without throwing', async () => {
    const clock = createManualClock(1000);
    const { logger, buffer } = createTestLogger();
    const failingKv = {
      get: async () => {
        throw new Error('read failed');
      },
      set: async () => {
        throw new Error('write failed');
      },
      delete: async () => {
        throw new Error('delete failed');
      },
      keys: async () => {
        throw new Error('keys failed');
      },
    };
    const cache = createTitleCache({ kv: failingKv, clock, logger, limit: 1, saveDelayMs: 10 });
    await cache.ensureLoaded();
    expect(buffer.entries().some((entry) => entry.message === 'title cache load failed')).toBe(
      true,
    );
    cache.set('a', '1');
    cache.set('b', '2');
    await cache.flush();
    expect(buffer.entries().some((entry) => entry.message === 'title cache write failed')).toBe(
      true,
    );
  });
});
