import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, type Result } from '../foundation/result';
import { collectionGeneration, createCollectionStorage } from './collectionStorage';
import {
  mergeTombstones,
  normalizeTombstones,
  normalizeVocabularyEntry,
  normalizeVocabularyList,
} from './normalize';
import {
  defaultReviewScheduler,
  reviewQueue,
  vocabularySummary,
  type ReviewScheduler,
} from './srs';
import {
  VOCABULARY_LIMIT,
  type CollectionSnapshot,
  type ReviewGrade,
  type Tombstones,
  type ToggleResult,
  type VocabularySummary,
  type WordEntry,
} from './types';
import { mergeWordEntry, vocabularyToAnkiTsv, vocabularyToCsv } from './vocabulary';

export const VOCABULARY_STORAGE_KEY = 'learning.vocabulary.v1';

export type VocabularyRepository = {
  list(): Promise<Result<WordEntry[]>>;
  snapshot(): Promise<Result<CollectionSnapshot<WordEntry>>>;
  add(entry: WordEntry): Promise<Result<WordEntry[]>>;
  toggle(entry: WordEntry): Promise<Result<{ result: ToggleResult; items: WordEntry[] }>>;
  update(id: string, patch: Partial<WordEntry>): Promise<Result<WordEntry[]>>;
  remove(id: string): Promise<Result<WordEntry[]>>;
  review(id: string, grade: ReviewGrade, now?: number): Promise<Result<WordEntry | undefined>>;
  due(now?: number): Promise<Result<WordEntry[]>>;
  summary(now?: number): Promise<Result<VocabularySummary>>;
  replaceFromSync(items: WordEntry[], tombstones: Tombstones): Promise<Result<WordEntry[]>>;
  importLegacy(raw: unknown): Promise<Result<WordEntry[]>>;
  exportCsv(): Promise<Result<string>>;
  exportAnkiTsv(): Promise<Result<string>>;
};

export type VocabularyRepositoryOptions = {
  kv: KeyValueStore;
  clock?: Clock;
  scheduler?: ReviewScheduler;
  storageKey?: string;
  logger?: Logger;
};

export function createVocabularyRepository(
  options: VocabularyRepositoryOptions,
): VocabularyRepository {
  const clock = options.clock ?? systemClock;
  const scheduler = options.scheduler ?? defaultReviewScheduler;
  const storage = createCollectionStorage<WordEntry>({
    kv: options.kv,
    key: options.storageKey ?? VOCABULARY_STORAGE_KEY,
    normalizeItems: normalizeVocabularyList,
    logger: options.logger,
  });
  let cache: CollectionSnapshot<WordEntry> | null = null;
  let cacheGeneration = -1;

  const ensure = async (): Promise<Result<CollectionSnapshot<WordEntry>>> => {
    const generation = collectionGeneration(storage.key);
    if (cache && cacheGeneration === generation) return ok(cache);
    const loaded = await storage.load();
    if (!loaded.ok) return loaded;
    cache = loaded.value;
    cacheGeneration = generation;
    return ok(cache);
  };

  const commit = async (
    next: CollectionSnapshot<WordEntry>,
  ): Promise<Result<CollectionSnapshot<WordEntry>>> => {
    const saved = await storage.save(next);
    if (!saved.ok) return saved;
    cache = next;
    cacheGeneration = collectionGeneration(storage.key);
    return ok(next);
  };

  const listResult = async (): Promise<Result<WordEntry[]>> => {
    const current = await ensure();
    return current.ok ? ok(current.value.items) : current;
  };

  return {
    list: listResult,
    async snapshot() {
      const current = await ensure();
      if (!current.ok) return current;
      return ok({
        items: [...current.value.items],
        tombstones: { ...current.value.tombstones },
      });
    },
    add(entry) {
      const normalized = normalizeVocabularyEntry(entry);
      if (!normalized) return Promise.resolve(err(AppError.parse('Invalid vocabulary entry')));
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        const tombstones = { ...current.value.tombstones };
        delete tombstones[normalized.id];
        const exists = current.value.items.some((item) => item.id === normalized.id);
        const items = exists
          ? current.value.items.map((item) =>
              item.id === normalized.id ? mergeWordEntry(item, normalized) : item,
            )
          : [normalized, ...current.value.items].slice(0, VOCABULARY_LIMIT);
        const next = await commit({ items, tombstones });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    toggle(entry) {
      const normalized = normalizeVocabularyEntry(entry);
      if (!normalized) return Promise.resolve(err(AppError.parse('Invalid vocabulary entry')));
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        const exists = current.value.items.some((item) => item.id === normalized.id);
        if (exists) {
          const deletedAt = clock.now();
          const next = await commit({
            items: current.value.items.filter((item) => item.id !== normalized.id),
            tombstones: { ...current.value.tombstones, [normalized.id]: deletedAt },
          });
          return next.ok ? ok({ result: 'removed', items: next.value.items }) : next;
        }
        if (current.value.items.length >= VOCABULARY_LIMIT) {
          return ok({ result: 'limit', items: current.value.items });
        }
        const tombstones = { ...current.value.tombstones };
        delete tombstones[normalized.id];
        const next = await commit({
          items: [normalized, ...current.value.items].slice(0, VOCABULARY_LIMIT),
          tombstones,
        });
        return next.ok ? ok({ result: 'added', items: next.value.items }) : next;
      });
    },
    update(id, patch) {
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        if (!current.value.items.some((item) => item.id === id)) {
          return ok(current.value.items);
        }
        const now = clock.now();
        const items = current.value.items.map((item) =>
          item.id === id ? { ...item, ...patch, updatedAt: patch.updatedAt ?? now } : item,
        );
        const next = await commit({ items, tombstones: current.value.tombstones });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    remove(id) {
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        if (!current.value.items.some((item) => item.id === id)) {
          return ok(current.value.items);
        }
        const next = await commit({
          items: current.value.items.filter((item) => item.id !== id),
          tombstones: { ...current.value.tombstones, [id]: clock.now() },
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    review(id, grade, now = clock.now()) {
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        const existing = current.value.items.find((item) => item.id === id);
        if (!existing) return ok(undefined);
        const result = scheduler.schedule(existing, grade, now);
        const reviewed: WordEntry = { ...existing, ...result, updatedAt: now };
        const items = current.value.items.map((item) => (item.id === id ? reviewed : item));
        const next = await commit({ items, tombstones: current.value.tombstones });
        return next.ok ? ok(reviewed) : next;
      });
    },
    async due(now = clock.now()) {
      const current = await ensure();
      return current.ok ? ok(reviewQueue(current.value.items, now)) : current;
    },
    async summary(now = clock.now()) {
      const current = await ensure();
      return current.ok ? ok(vocabularySummary(current.value.items, now)) : current;
    },
    replaceFromSync(items, tombstones) {
      return storage.exclusive(async () => {
        const next = await commit({
          items: normalizeVocabularyList(items).slice(0, VOCABULARY_LIMIT),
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
        const legacyItems = normalizeVocabularyList(Array.isArray(raw) ? raw : record?.vocabulary);
        const legacyTombstones = normalizeTombstones(record?.vocabularyTombstones);
        const byId = new Map<string, WordEntry>();
        for (const item of legacyItems) byId.set(item.id, item);
        for (const item of current.value.items) byId.set(item.id, item);
        const items = Array.from(byId.values()).slice(0, VOCABULARY_LIMIT);
        const next = await commit({
          items,
          tombstones: mergeTombstones(current.value.tombstones, legacyTombstones),
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    async exportCsv() {
      const listed = await listResult();
      return listed.ok ? ok(vocabularyToCsv(listed.value)) : listed;
    },
    async exportAnkiTsv() {
      const listed = await listResult();
      return listed.ok ? ok(vocabularyToAnkiTsv(listed.value)) : listed;
    },
  };
}
