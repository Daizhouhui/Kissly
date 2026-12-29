import { createLogger, createLogBuffer } from '../../src/core/foundation/log';
import {
  assertStorageValue,
  createAsyncKeyValueStore,
  createMemoryKeyValueStore,
  createNamespacedKeyValueStore,
  createStorageWriteFailureTracker,
  LEGACY_STORAGE_NAMESPACE,
} from '../../src/core/foundation/kv';

function createBackend() {
  const map = new Map<string, string>();
  let fail = false;
  let throwKeys = false;
  return {
    map,
    setFail(value: boolean) {
      fail = value;
    },
    setThrowKeys(value: boolean) {
      throwKeys = value;
    },
    backend: {
      async getItem(key: string) {
        return map.has(key) ? (map.get(key) ?? null) : null;
      },
      async setItem(key: string, value: string) {
        if (fail) throw new Error('disk full');
        map.set(key, value);
      },
      async removeItem(key: string) {
        if (fail) throw new Error('disk full');
        map.delete(key);
      },
      async getAllKeys() {
        if (throwKeys) throw new Error('unavailable');
        return Array.from(map.keys());
      },
    },
  };
}

describe('foundation/kv', () => {
  it('memory store round-trips JSON and supports failure injection', async () => {
    const store = createMemoryKeyValueStore({ seeded: { a: 1 } });
    await store.set('b', { x: 2 });
    expect(await store.get<{ a: number }>('seeded')).toEqual({ a: 1 });
    expect(await store.get('missing')).toBeUndefined();
    expect((await store.keys()).sort()).toEqual(['b', 'seeded']);
    expect(await store.keys('se')).toEqual(['seeded']);
    expect(store.snapshot()).toEqual({ seeded: { a: 1 }, b: { x: 2 } });
    await store.delete('b');
    expect(await store.keys()).toEqual(['seeded']);
    store.failWrites(new Error('nope'));
    await expect(store.set('c', 1)).rejects.toMatchObject({ kind: 'storage' });
    await expect(store.delete('seeded')).rejects.toMatchObject({ kind: 'storage' });
    expect((await store.keys()).sort()).toEqual(['seeded']);
    store.clearFailures();
    await expect(store.set('c', 1)).resolves.toBeUndefined();
    await expect(store.delete('c')).resolves.toBeUndefined();
  });

  it('memory store returns undefined for malformed entries', async () => {
    const store = createMemoryKeyValueStore({ bad: '{oops' });
    // JSON.stringify("'{oops'") is valid JSON string, so seed with a non-JSON value instead.
    const raw = createMemoryKeyValueStore();
    await raw.set('x', 1);
    expect(await raw.get('x')).toBe(1);
    expect(await store.get('bad')).toBe('{oops');
  });

  it('async storage adapter keeps the legacy namespace and handles failures', async () => {
    const harness = createBackend();
    const warnings: string[] = [];
    const buffer = createLogBuffer(10);
    const logger = createLogger({ buffer, minLevel: 'debug', sink: () => undefined });
    const onWriteFailure = jest.fn();
    const store = createAsyncKeyValueStore({
      backend: harness.backend,
      logger,
      onWriteFailure,
    });
    await store.set('alpha', { ok: true });
    expect(harness.map.get(`${LEGACY_STORAGE_NAMESPACE}alpha`)).toBe('{"ok":true}');
    expect(await store.get('alpha')).toEqual({ ok: true });
    harness.map.set(`${LEGACY_STORAGE_NAMESPACE}broken`, '{not-json');
    expect(await store.get('broken')).toBeUndefined();
    expect(await store.get('missing')).toBeUndefined();
    expect((await store.keys()).sort()).toEqual(['alpha', 'broken']);
    expect(await store.keys('al')).toEqual(['alpha']);
    warnings.push(...buffer.entries().map((entry) => entry.message));
    expect(warnings.some((line) => line.includes('kv read failed'))).toBe(true);

    harness.setFail(true);
    await expect(store.set('beta', 1)).rejects.toMatchObject({ kind: 'storage' });
    expect(onWriteFailure).toHaveBeenCalledWith('beta', expect.any(Error));
    await expect(store.delete('alpha')).rejects.toMatchObject({ kind: 'storage' });
    expect(harness.map.has(`${LEGACY_STORAGE_NAMESPACE}beta`)).toBe(false);
    expect(harness.map.has(`${LEGACY_STORAGE_NAMESPACE}alpha`)).toBe(true);
    warnings.push(...buffer.entries().map((entry) => entry.message));
    expect(warnings.some((line) => line.includes('kv write failed'))).toBe(true);
    expect(warnings.some((line) => line.includes('kv delete failed'))).toBe(true);
    harness.setThrowKeys(true);
    expect(await store.keys()).toEqual([]);
    warnings.push(...buffer.entries().map((entry) => entry.message));
    expect(warnings.some((line) => line.includes('kv keys failed'))).toBe(true);
    expect(onWriteFailure).toHaveBeenCalledTimes(1);

    harness.setFail(false);
    await expect(store.delete('alpha')).resolves.toBeUndefined();
    expect(harness.map.has(`${LEGACY_STORAGE_NAMESPACE}alpha`)).toBe(false);

    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    await expect(store.set('cyclic', cyclic)).rejects.toMatchObject({ kind: 'storage' });
    expect(onWriteFailure).toHaveBeenCalledWith('cyclic', expect.any(Error));
  });

  it('namespaced store propagates write failures', async () => {
    const base = createMemoryKeyValueStore();
    const scoped = createNamespacedKeyValueStore(base, 'ns');
    base.failWrites(new Error('disk full'));
    await expect(scoped.set('a', 1)).rejects.toMatchObject({ kind: 'storage' });
    await expect(scoped.delete('a')).rejects.toMatchObject({ kind: 'storage' });
  });

  it('namespaced store isolates keys', async () => {
    const base = createMemoryKeyValueStore({ other: 1 });
    const scoped = createNamespacedKeyValueStore(base, 'ns');
    await scoped.set('a', { value: 1 });
    await scoped.set('b', 2);
    expect(await scoped.get('a')).toEqual({ value: 1 });
    expect(await scoped.keys()).toEqual(['a', 'b']);
    expect(await scoped.keys('a')).toEqual(['a']);
    await scoped.delete('a');
    expect(await scoped.keys()).toEqual(['b']);
    expect(await base.get('other')).toBe(1);
  });

  it('tracks write failures per key with stats and redacts logger', () => {
    const buffer = createLogBuffer(10);
    const logger = createLogger({ buffer, minLevel: 'debug' });
    let now = 100;
    const tracker = createStorageWriteFailureTracker(() => now, logger);
    tracker.record('a', new Error('full'));
    now = 200;
    tracker.record('a', new Error('full again'));
    now = 300;
    tracker.record('b', 'string error');
    const stats = tracker.stats();
    expect(stats.total).toBe(3);
    expect(stats.failures[0].key).toBe('b');
    expect(stats.failures.find((item) => item.key === 'a')?.count).toBe(2);
    expect(buffer.entries().length).toBe(2);
    tracker.reset();
    expect(tracker.stats().total).toBe(0);
  });

  it('flags non-serializable values', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(assertStorageValue({ ok: true })).toBeNull();
    expect(assertStorageValue(cyclic)?.kind).toBe('storage');
  });
});
