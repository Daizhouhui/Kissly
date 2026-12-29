import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, type Result } from '../foundation/result';
import { collectionGeneration, createCollectionStorage } from './collectionStorage';
import {
  mergeTombstones,
  normalizeSentence,
  normalizeSentenceList,
  normalizeTombstones,
} from './normalize';
import {
  SENTENCE_FAVORITE_LIMIT,
  type CollectionSnapshot,
  type SentenceFavorite,
  type Tombstones,
  type ToggleResult,
} from './types';

export const SENTENCE_FAVORITES_STORAGE_KEY = 'learning.sentences.v1';

export type SentenceFavoritesRepository = {
  list(): Promise<Result<SentenceFavorite[]>>;
  snapshot(): Promise<Result<CollectionSnapshot<SentenceFavorite>>>;
  toggle(
    item: SentenceFavorite,
  ): Promise<Result<{ result: ToggleResult; items: SentenceFavorite[] }>>;
  remove(id: string): Promise<Result<SentenceFavorite[]>>;
  removeMany(ids: string[]): Promise<Result<SentenceFavorite[]>>;
  replaceFromSync(
    items: SentenceFavorite[],
    tombstones: Tombstones,
  ): Promise<Result<SentenceFavorite[]>>;
  importLegacy(raw: unknown): Promise<Result<SentenceFavorite[]>>;
};

export type SentenceFavoritesRepositoryOptions = {
  kv: KeyValueStore;
  clock?: Clock;
  storageKey?: string;
  logger?: Logger;
};

export function createSentenceFavoritesRepository(
  options: SentenceFavoritesRepositoryOptions,
): SentenceFavoritesRepository {
  const clock = options.clock ?? systemClock;
  const storage = createCollectionStorage<SentenceFavorite>({
    kv: options.kv,
    key: options.storageKey ?? SENTENCE_FAVORITES_STORAGE_KEY,
    normalizeItems: normalizeSentenceList,
    logger: options.logger,
  });
  let cache: CollectionSnapshot<SentenceFavorite> | null = null;
  let cacheGeneration = -1;

  const ensure = async (): Promise<Result<CollectionSnapshot<SentenceFavorite>>> => {
    const generation = collectionGeneration(storage.key);
    if (cache && cacheGeneration === generation) return ok(cache);
    const loaded = await storage.load();
    if (!loaded.ok) return loaded;
    cache = loaded.value;
    cacheGeneration = generation;
    return ok(cache);
  };

  const commit = async (
    next: CollectionSnapshot<SentenceFavorite>,
  ): Promise<Result<CollectionSnapshot<SentenceFavorite>>> => {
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
      const normalized = normalizeSentence(item);
      if (!normalized) return Promise.resolve(err(AppError.parse('Invalid sentence favorite')));
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        const exists = current.value.items.some((entry) => entry.id === normalized.id);
        if (exists) {
          const next = await commit({
            items: current.value.items.filter((entry) => entry.id !== normalized.id),
            tombstones: { ...current.value.tombstones, [normalized.id]: clock.now() },
          });
          return next.ok ? ok({ result: 'removed', items: next.value.items }) : next;
        }
        if (current.value.items.length >= SENTENCE_FAVORITE_LIMIT) {
          return ok({ result: 'limit', items: current.value.items });
        }
        const tombstones = { ...current.value.tombstones };
        delete tombstones[normalized.id];
        const next = await commit({
          items: [normalized, ...current.value.items].slice(0, SENTENCE_FAVORITE_LIMIT),
          tombstones,
        });
        return next.ok ? ok({ result: 'added', items: next.value.items }) : next;
      });
    },
    remove(id) {
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        if (!current.value.items.some((entry) => entry.id === id)) {
          return ok(current.value.items);
        }
        const next = await commit({
          items: current.value.items.filter((entry) => entry.id !== id),
          tombstones: { ...current.value.tombstones, [id]: clock.now() },
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    removeMany(ids) {
      return storage.exclusive(async () => {
        const targets = new Set(ids);
        const current = await ensure();
        if (!current.ok) return current;
        const deletedAt = clock.now();
        const tombstones = { ...current.value.tombstones };
        for (const id of targets) tombstones[id] = deletedAt;
        const next = await commit({
          items: current.value.items.filter((entry) => !targets.has(entry.id)),
          tombstones,
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    replaceFromSync(items, tombstones) {
      return storage.exclusive(async () => {
        const next = await commit({
          items: normalizeSentenceList(items).slice(0, SENTENCE_FAVORITE_LIMIT),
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
        const legacyItems = normalizeSentenceList(
          Array.isArray(raw) ? raw : record?.sentenceFavorites,
        );
        const legacyTombstones = normalizeTombstones(record?.sentenceTombstones);
        const byId = new Map<string, SentenceFavorite>();
        for (const item of legacyItems) byId.set(item.id, item);
        for (const item of current.value.items) byId.set(item.id, item);
        const items = Array.from(byId.values()).slice(0, SENTENCE_FAVORITE_LIMIT);
        const next = await commit({
          items,
          tombstones: mergeTombstones(current.value.tombstones, legacyTombstones),
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
  };
}
