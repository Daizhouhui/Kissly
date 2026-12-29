import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, type Result } from '../foundation/result';
import { collectionGeneration, createCollectionStorage } from './collectionStorage';
import { mergeHistoryEntry } from './history';
import {
  mergeTombstones,
  normalizeHistoryEntry,
  normalizeHistoryList,
  normalizeTombstones,
} from './normalize';
import {
  HISTORY_LIMIT,
  type CollectionSnapshot,
  type HistoryItem,
  type HistoryPatch,
  type Tombstones,
} from './types';

export const HISTORY_STORAGE_KEY = 'learning.history.v1';

export type HistoryRepository = {
  list(): Promise<Result<HistoryItem[]>>;
  snapshot(): Promise<Result<CollectionSnapshot<HistoryItem>>>;
  record(patch: HistoryPatch, now?: number): Promise<Result<HistoryItem[]>>;
  remove(videoIds: string[]): Promise<Result<HistoryItem[]>>;
  clear(): Promise<Result<HistoryItem[]>>;
  replaceFromSync(items: HistoryItem[], tombstones: Tombstones): Promise<Result<HistoryItem[]>>;
  importLegacy(raw: unknown): Promise<Result<HistoryItem[]>>;
};

export type HistoryRepositoryOptions = {
  kv: KeyValueStore;
  clock?: Clock;
  storageKey?: string;
  logger?: Logger;
};

export function createHistoryRepository(options: HistoryRepositoryOptions): HistoryRepository {
  const clock = options.clock ?? systemClock;
  const storage = createCollectionStorage<HistoryItem>({
    kv: options.kv,
    key: options.storageKey ?? HISTORY_STORAGE_KEY,
    normalizeItems: normalizeHistoryList,
    logger: options.logger,
  });
  let cache: CollectionSnapshot<HistoryItem> | null = null;
  let cacheGeneration = -1;

  const ensure = async (): Promise<Result<CollectionSnapshot<HistoryItem>>> => {
    const generation = collectionGeneration(storage.key);
    if (cache && cacheGeneration === generation) return ok(cache);
    const loaded = await storage.load();
    if (!loaded.ok) return loaded;
    cache = loaded.value;
    cacheGeneration = generation;
    return ok(cache);
  };

  const commit = async (
    next: CollectionSnapshot<HistoryItem>,
  ): Promise<Result<CollectionSnapshot<HistoryItem>>> => {
    const saved = await storage.save(next);
    if (!saved.ok) return saved;
    cache = next;
    cacheGeneration = collectionGeneration(storage.key);
    return ok(next);
  };

  return {
    async list() {
      const current = await ensure();
      return current.ok ? ok(current.value.items) : current;
    },
    async snapshot() {
      const current = await ensure();
      if (!current.ok) return current;
      return ok({
        items: [...current.value.items],
        tombstones: { ...current.value.tombstones },
      });
    },
    record(patch, now = clock.now()) {
      if (!patch.videoId) return Promise.resolve(err(AppError.parse('videoId is required')));
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        const previous = current.value.items.find((entry) => entry.videoId === patch.videoId);
        const merged = normalizeHistoryEntry(mergeHistoryEntry(previous, patch, now));
        if (!merged) return err(AppError.parse('Invalid history entry'));
        const others = current.value.items.filter((entry) => entry.videoId !== patch.videoId);
        const tombstones = { ...current.value.tombstones };
        delete tombstones[patch.videoId];
        const next = await commit({
          items: [merged, ...others].slice(0, HISTORY_LIMIT),
          tombstones,
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    remove(videoIds) {
      return storage.exclusive(async () => {
        const targets = new Set(videoIds);
        const current = await ensure();
        if (!current.ok) return current;
        const deletedAt = clock.now();
        const tombstones = { ...current.value.tombstones };
        for (const videoId of targets) tombstones[videoId] = deletedAt;
        const next = await commit({
          items: current.value.items.filter((entry) => !targets.has(entry.videoId)),
          tombstones,
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    clear() {
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        const deletedAt = clock.now();
        const tombstones = { ...current.value.tombstones };
        for (const entry of current.value.items) tombstones[entry.videoId] = deletedAt;
        const next = await commit({ items: [], tombstones });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    replaceFromSync(items, tombstones) {
      return storage.exclusive(async () => {
        const next = await commit({
          items: normalizeHistoryList(items).slice(0, HISTORY_LIMIT),
          tombstones: normalizeTombstones(tombstones),
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    importLegacy(raw) {
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        const record =
          raw && typeof raw === 'object' && !Array.isArray(raw)
            ? (raw as Record<string, unknown>)
            : null;
        const legacyItems = normalizeHistoryList(Array.isArray(raw) ? raw : record?.history);
        const legacyTombstones = normalizeTombstones(record?.historyTombstones);
        const byId = new Map<string, HistoryItem>();
        for (const item of legacyItems) byId.set(item.videoId, item);
        for (const item of current.value.items) byId.set(item.videoId, item);
        const next = await commit({
          items: Array.from(byId.values()).slice(0, HISTORY_LIMIT),
          tombstones: mergeTombstones(current.value.tombstones, legacyTombstones),
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
  };
}
