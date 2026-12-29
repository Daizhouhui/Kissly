import { createManualClock } from '../../foundation/clock';
import { createBoundedTtlCache } from '../boundedCache';

type Entry = { at: number; value: number };

describe('createBoundedTtlCache', () => {
  it('returns entries within the TTL and prunes stale ones on access', () => {
    const clock = createManualClock(0);
    const cache = createBoundedTtlCache<Entry>({ maxEntries: 10, ttlMs: 1000, clock });
    cache.set('a', { at: clock.now(), value: 1 });
    expect(cache.get('a')?.value).toBe(1);
    clock.advance(1001);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.size()).toBe(0);
  });

  it('evicts the least-recently-used entry once at the capacity ceiling', () => {
    const clock = createManualClock(0);
    const cache = createBoundedTtlCache<Entry>({ maxEntries: 3, clock });
    cache.set('a', { at: 0, value: 1 });
    cache.set('b', { at: 0, value: 2 });
    cache.set('c', { at: 0, value: 3 });
    // Refresh a so it stays resident; b becomes the oldest entry.
    expect(cache.get('a')?.value).toBe(1);
    cache.set('d', { at: 0, value: 4 });
    expect(cache.get('a')?.value).toBe(1);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('c')?.value).toBe(3);
    expect(cache.get('d')?.value).toBe(4);
    expect(cache.size()).toBe(3);
  });

  it('updates an existing entry in place without growing the map', () => {
    const clock = createManualClock(0);
    const cache = createBoundedTtlCache<Entry>({ maxEntries: 3, clock });
    cache.set('a', { at: 0, value: 1 });
    cache.set('a', { at: 0, value: 2 });
    expect(cache.size()).toBe(1);
    expect(cache.get('a')?.value).toBe(2);
  });

  it('supports delete, clear and size', () => {
    const clock = createManualClock(0);
    const cache = createBoundedTtlCache<Entry>({ maxEntries: 3, clock });
    cache.set('a', { at: 0, value: 1 });
    cache.set('b', { at: 0, value: 2 });
    cache.delete('a');
    expect(cache.size()).toBe(1);
    cache.clear();
    expect(cache.size()).toBe(0);
  });

  it('prunes other stale entries when a new entry is inserted', () => {
    const clock = createManualClock(0);
    const cache = createBoundedTtlCache<Entry>({ maxEntries: 10, ttlMs: 1000, clock });
    cache.set('a', { at: 0, value: 1 });
    clock.advance(1001);
    cache.set('b', { at: clock.now(), value: 2 });
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')?.value).toBe(2);
  });
});
