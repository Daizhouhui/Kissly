import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, type Result } from '../foundation/result';
import { collectionGeneration, createCollectionStorage } from './collectionStorage';
import {
  mergeTombstones,
  normalizeFavorite,
  normalizeFavoriteList,
  normalizeTombstones,
} from './normalize';
import type { CollectionSnapshot, FavoriteItem, Tombstones } from './types';

export const FAVORITES_STORAGE_KEY = 'learning.favorites.v1';

export type FavoritesRepository = {
  list(): Promise<Result<FavoriteItem[]>>;
  snapshot(): Promise<Result<CollectionSnapshot<FavoriteItem>>>;
  toggle(item: FavoriteItem): Promise<Result<{ added: boolean; items: FavoriteItem[] }>>;
  remove(videoId: string): Promise<Result<FavoriteItem[]>>;
  removeMany(videoIds: string[]): Promise<Result<FavoriteItem[]>>;
  replaceFromSync(items: FavoriteItem[], tombstones: Tombstones): Promise<Result<FavoriteItem[]>>;
  importLegacy(raw: unknown): Promise<Result<FavoriteItem[]>>;
};

export type FavoritesRepositoryOptions = {
  kv: KeyValueStore;
  clock?: Clock;
  storageKey?: string;
  logger?: Logger;
};

/**
 * Video favorites (legacy store `favorites`). Captain ruling: video favorites
 * belong to the learning module, not library.
 */
export function createFavoritesRepository(
  options: FavoritesRepositoryOptions,
): FavoritesRepository {
  const clock = options.clock ?? systemClock;
  const storage = createCollectionStorage<FavoriteItem>({
    kv: options.kv,
    key: options.storageKey ?? FAVORITES_STORAGE_KEY,
    normalizeItems: normalizeFavoriteList,
    logger: options.logger,
  });
  let cache: CollectionSnapshot<FavoriteItem> | null = null;
  let cacheGeneration = -1;

  const ensure = async (): Promise<Result<CollectionSnapshot<FavoriteItem>>> => {
    const generation = collectionGeneration(storage.key);
    if (cache && cacheGeneration === generation) return ok(cache);
    const loaded = await storage.load();
    if (!loaded.ok) return loaded;
    cache = loaded.value;
    cacheGeneration = generation;
    return ok(cache);
  };

  const commit = async (
    next: CollectionSnapshot<FavoriteItem>,
  ): Promise<Result<CollectionSnapshot<FavoriteItem>>> => {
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
    toggle(item) {
      const normalized = normalizeFavorite(item);
      if (!normalized) return Promise.resolve(err(AppError.parse('Invalid favorite item')));
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        const exists = current.value.items.some((entry) => entry.videoId === normalized.videoId);
        if (exists) {
          const next = await commit({
            items: current.value.items.filter((entry) => entry.videoId !== normalized.videoId),
            tombstones: { ...current.value.tombstones, [normalized.videoId]: clock.now() },
          });
          return next.ok ? ok({ added: false, items: next.value.items }) : next;
        }
        const tombstones = { ...current.value.tombstones };
        delete tombstones[normalized.videoId];
        const next = await commit({
          items: [normalized, ...current.value.items],
          tombstones,
        });
        return next.ok ? ok({ added: true, items: next.value.items }) : next;
      });
    },
    remove(videoId) {
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        if (!current.value.items.some((entry) => entry.videoId === videoId)) {
          return ok(current.value.items);
        }
        const next = await commit({
          items: current.value.items.filter((entry) => entry.videoId !== videoId),
          tombstones: { ...current.value.tombstones, [videoId]: clock.now() },
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    removeMany(videoIds) {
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
    replaceFromSync(items, tombstones) {
      return storage.exclusive(async () => {
        const next = await commit({
          items: normalizeFavoriteList(items),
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
        const legacyItems = normalizeFavoriteList(Array.isArray(raw) ? raw : record?.favorites);
        const legacyTombstones = normalizeTombstones(record?.favoriteTombstones);
        const byId = new Map<string, FavoriteItem>();
        for (const item of legacyItems) byId.set(item.videoId, item);
        for (const item of current.value.items) byId.set(item.videoId, item);
        const next = await commit({
          items: Array.from(byId.values()),
          tombstones: mergeTombstones(current.value.tombstones, legacyTombstones),
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
  };
}
