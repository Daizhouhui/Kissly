import type { Logger } from './log';
import { toAppError, AppError } from './result';

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  keys(prefix?: string): Promise<string[]>;
}

export type AsyncStorageBackend = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
};

export const LEGACY_STORAGE_NAMESPACE = 'kissmobile:';

export type StorageWriteFailureInfo = {
  key: string;
  count: number;
  lastAt: number;
  lastError: string;
};

export type StorageWriteFailureTracker = {
  record(key: string, error: unknown): void;
  stats(): { total: number; failures: StorageWriteFailureInfo[] };
  reset(): void;
};

export function createStorageWriteFailureTracker(
  clock: () => number = () => Date.now(),
  logger?: Logger,
): StorageWriteFailureTracker {
  const failures = new Map<string, StorageWriteFailureInfo>();
  const warned = new Set<string>();
  let total = 0;

  const describe = (error: unknown) =>
    error instanceof Error ? error.message || error.name : String(error);

  return {
    record(key, error) {
      total += 1;
      const previous = failures.get(key);
      const message = describe(error);
      failures.set(key, {
        key,
        count: (previous?.count ?? 0) + 1,
        lastAt: clock(),
        lastError: message,
      });
      if (!warned.has(key)) {
        warned.add(key);
        logger?.warn('storage write failed', { key }, error);
      }
    },
    stats() {
      return {
        total,
        failures: Array.from(failures.values())
          .map((item) => ({ ...item }))
          .sort((a, b) => b.lastAt - a.lastAt),
      };
    },
    reset() {
      failures.clear();
      warned.clear();
      total = 0;
    },
  };
}

export type AsyncKeyValueStoreOptions = {
  backend: AsyncStorageBackend;
  namespace?: string;
  logger?: Logger;
  onWriteFailure?: (key: string, error: unknown) => void;
};

export function createAsyncKeyValueStore(options: AsyncKeyValueStoreOptions): KeyValueStore {
  const namespace = options.namespace ?? LEGACY_STORAGE_NAMESPACE;

  const stripNamespace = (fullKey: string) =>
    fullKey.startsWith(namespace) ? fullKey.slice(namespace.length) : fullKey;

  return {
    async get<T>(key: string): Promise<T | undefined> {
      try {
        const raw = await options.backend.getItem(namespace + key);
        if (raw === null || raw === undefined || raw === '') return undefined;
        return JSON.parse(raw) as T;
      } catch (error) {
        options.logger?.warn('kv read failed', { key }, error);
        return undefined;
      }
    },
    async set(key: string, value: unknown): Promise<void> {
      try {
        const serialized = JSON.stringify(value);
        if (serialized === undefined) {
          throw AppError.storage('Unsupported storage value');
        }
        await options.backend.setItem(namespace + key, serialized);
      } catch (error) {
        options.onWriteFailure?.(key, error);
        options.logger?.warn('kv write failed', { key }, error);
        throw toAppError(error, 'storage');
      }
    },
    async delete(key: string): Promise<void> {
      try {
        await options.backend.removeItem(namespace + key);
      } catch (error) {
        options.logger?.warn('kv delete failed', { key }, error);
        throw toAppError(error, 'storage');
      }
    },
    async keys(prefix?: string): Promise<string[]> {
      try {
        const all = await options.backend.getAllKeys();
        const scoped = all.filter((key) => key.startsWith(namespace)).map(stripNamespace);
        if (!prefix) return scoped;
        return scoped.filter((key) => key.startsWith(prefix));
      } catch (error) {
        options.logger?.warn('kv keys failed', { prefix }, error);
        return [];
      }
    },
  };
}

export type MemoryKeyValueStore = KeyValueStore & {
  snapshot(): Record<string, unknown>;
  failWrites(error: unknown): void;
  clearFailures(): void;
};

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createMemoryKeyValueStore(
  initial: Record<string, unknown> = {},
): MemoryKeyValueStore {
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(initial)) {
    map.set(key, JSON.stringify(value));
  }
  let writeError: unknown = undefined;

  const store: MemoryKeyValueStore = {
    async get<T>(key: string): Promise<T | undefined> {
      const raw = map.get(key);
      if (raw === undefined) return undefined;
      try {
        return JSON.parse(raw) as T;
      } catch {
        // 内存存储仅用于测试/临时兜底：坏项按缺失返回 undefined，不落持久层、不留错误痕迹。
        return undefined;
      }
    },
    async set(key: string, value: unknown) {
      if (writeError !== undefined) {
        throw toAppError(writeError, 'storage');
      }
      map.set(key, JSON.stringify(value));
    },
    async delete(key: string) {
      if (writeError !== undefined) {
        throw toAppError(writeError, 'storage');
      }
      map.delete(key);
    },
    async keys(prefix?: string) {
      const all = Array.from(map.keys());
      return prefix ? all.filter((key) => key.startsWith(prefix)) : all;
    },
    snapshot() {
      const result: Record<string, unknown> = {};
      for (const [key, raw] of map.entries()) {
        result[key] = JSON.parse(raw);
      }
      return result;
    },
    failWrites(error) {
      writeError = error ?? new Error('memory store write failure');
    },
    clearFailures() {
      writeError = undefined;
    },
  };
  return store;
}

export function createNamespacedKeyValueStore(
  store: KeyValueStore,
  namespace: string,
): KeyValueStore {
  const separator = ':';
  const scopedKey = (key: string) => `${namespace}${separator}${key}`;
  return {
    get: (key) => store.get(scopedKey(key)),
    set: (key, value) => store.set(scopedKey(key), cloneValue(value)),
    delete: (key) => store.delete(scopedKey(key)),
    async keys(prefix?: string) {
      const all = await store.keys(scopedKey(''));
      const base = scopedKey('');
      return all
        .filter((key) => !prefix || key.startsWith(base + prefix))
        .map((key) => key.slice(base.length));
    },
  };
}

export function assertStorageValue(value: unknown): AppError | null {
  try {
    JSON.stringify(value);
    return null;
  } catch (error) {
    return toAppError(error, 'storage');
  }
}
