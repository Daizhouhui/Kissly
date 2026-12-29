import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, type Result } from '../foundation/result';
import { collectionGeneration, createCollectionStorage } from './collectionStorage';
import {
  isValidMastery,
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
  DEFAULT_BOOK_ID,
  VOCABULARY_LIMIT,
  type CollectionSnapshot,
  type ReviewGrade,
  type Tombstones,
  type ToggleResult,
  type VocabularySummary,
  type WordBook,
  type WordEntry,
} from './types';
import { mergeWordEntry, vocabularyToAnkiTsv, vocabularyToCsv } from './vocabulary';
import {
  BOOKS_STORAGE_KEY,
  mergeWordBooks,
  newBookId,
  normalizeBookName,
  normalizeWordBookList,
  resolveBookId,
} from './wordBooks';

export const VOCABULARY_STORAGE_KEY = 'learning.vocabulary.v1';

export type AddBookInput = { name: string; note?: string };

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
  /** Entries owned by the given book; undefined/empty bookId resolves to the default book. */
  listByBook(bookId: string | undefined): Promise<Result<WordEntry[]>>;
  /** Active (non-archived) books, ordered by createdAt then id. */
  listBooks(): Promise<Result<WordBook[]>>;
  addBook(input: AddBookInput): Promise<Result<WordBook[]>>;
  renameBook(id: string, name: string): Promise<Result<WordBook[]>>;
  /** Soft-archive a book; its entries fall back to the default book. */
  archiveBook(id: string): Promise<Result<WordBook[]>>;
  /** Persist manual ordering slots for the listed active books (reserved). */
  reorderBooks(ids: string[]): Promise<Result<WordBook[]>>;
  /** Sync adapter helper: active + archived books snapshot. */
  snapshotBooks(): Promise<Result<WordBook[]>>;
  /** Sync adapter helper: LWW merge incoming books over local. */
  replaceBooksFromSync(books: WordBook[]): Promise<Result<WordBook[]>>;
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
    if (!current.ok) return current;
    const books = await ensureBooks();
    if (!books.ok) return books;
    return ok(reconcileEntries(current.value.items, activeBookIds(books.value.items)));
  };

  const booksStorage = createCollectionStorage<WordBook>({
    kv: options.kv,
    key: BOOKS_STORAGE_KEY,
    normalizeItems: normalizeWordBookList,
    logger: options.logger,
  });
  let booksCache: CollectionSnapshot<WordBook> | null = null;
  let booksCacheGeneration = -1;

  const ensureBooks = async (): Promise<Result<CollectionSnapshot<WordBook>>> => {
    const generation = collectionGeneration(booksStorage.key);
    if (booksCache && booksCacheGeneration === generation) return ok(booksCache);
    const loaded = await booksStorage.load();
    if (!loaded.ok) return loaded;
    booksCache = loaded.value;
    booksCacheGeneration = generation;
    return ok(booksCache);
  };

  const commitBooks = async (
    next: CollectionSnapshot<WordBook>,
  ): Promise<Result<CollectionSnapshot<WordBook>>> => {
    const saved = await booksStorage.save(next);
    if (!saved.ok) return saved;
    booksCache = next;
    booksCacheGeneration = collectionGeneration(booksStorage.key);
    return ok(next);
  };

  const activeBookIds = (books: WordBook[]): Set<string> =>
    new Set(books.filter((book) => !book.archived).map((book) => book.id));

  /** Drop dangling/archived bookIds; keep entries untouched otherwise. */
  const reconcileEntries = (entries: WordEntry[], ids: ReadonlySet<string>): WordEntry[] =>
    entries.map((entry) => {
      const resolved = resolveBookId(entry.bookId, ids);
      if ((resolved ?? undefined) === (entry.bookId ?? undefined)) return entry;
      const { bookId: _removed, ...rest } = entry;
      return resolved ? { ...rest, bookId: resolved } : rest;
    });

  const activeBooks = (books: WordBook[]): WordBook[] =>
    books
      .filter((book) => !book.archived)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  return {
    list: listResult,
    async snapshot() {
      const current = await ensure();
      if (!current.ok) return current;
      const books = await ensureBooks();
      if (!books.ok) return books;
      const ids = activeBookIds(books.value.items);
      return ok({
        items: reconcileEntries(current.value.items, ids),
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
        let nextPatch = patch;
        if (patch.mastery !== undefined && !isValidMastery(patch.mastery)) {
          return err(AppError.parse('Invalid mastery'));
        }
        if (patch.bookId !== undefined) {
          const books = await ensureBooks();
          if (!books.ok) return books;
          const resolved = resolveBookId(patch.bookId, activeBookIds(books.value.items));
          if (patch.bookId !== '' && !resolved) {
            return err(AppError.parse('Invalid book id'));
          }
          nextPatch = { ...patch, bookId: resolved };
        }
        const now = clock.now();
        const items = current.value.items.map((item) => {
          if (item.id !== id) return item;
          const merged = { ...item, ...nextPatch, updatedAt: nextPatch.updatedAt ?? now };
          if (merged.bookId === undefined) delete merged.bookId;
          return merged;
        });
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
        const books = await ensureBooks();
        if (!books.ok) return books;
        const ids = activeBookIds(books.value.items);
        const reconciled = reconcileEntries(
          normalizeVocabularyList(items).slice(0, VOCABULARY_LIMIT),
          ids,
        );
        const next = await commit({
          items: reconciled,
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
        const books = await ensureBooks();
        if (!books.ok) return books;
        const items = reconcileEntries(
          Array.from(byId.values()).slice(0, VOCABULARY_LIMIT),
          activeBookIds(books.value.items),
        );
        const next = await commit({
          items,
          tombstones: mergeTombstones(current.value.tombstones, legacyTombstones),
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    listByBook(bookId) {
      return storage.exclusive(async () => {
        const current = await ensure();
        if (!current.ok) return current;
        const books = await ensureBooks();
        if (!books.ok) return books;
        const ids = activeBookIds(books.value.items);
        const resolved = resolveBookId(bookId, ids);
        const entries = reconcileEntries(current.value.items, ids);
        const filtered = resolved
          ? entries.filter((item) => (item.bookId ?? DEFAULT_BOOK_ID) === resolved)
          : entries.filter((item) => !item.bookId);
        return ok(filtered);
      });
    },
    async listBooks() {
      const books = await ensureBooks();
      if (!books.ok) return books;
      return ok(activeBooks(books.value.items));
    },
    addBook(input) {
      const name = normalizeBookName(input.name);
      if (!name) return Promise.resolve(err(AppError.parse('Invalid book name')));
      return booksStorage.exclusive(async () => {
        const current = await ensureBooks();
        if (!current.ok) return current;
        const now = clock.now();
        const book: WordBook = {
          id: newBookId(),
          name,
          createdAt: now,
          updatedAt: now,
          sortOrder: current.value.items.length,
          note: typeof input.note === 'string' && input.note.trim() ? input.note.trim() : undefined,
        };
        const next = await commitBooks({
          items: [...current.value.items, book],
          tombstones: current.value.tombstones,
        });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    renameBook(id, name) {
      const cleaned = normalizeBookName(name);
      if (!cleaned) return Promise.resolve(err(AppError.parse('Invalid book name')));
      return booksStorage.exclusive(async () => {
        const current = await ensureBooks();
        if (!current.ok) return current;
        if (!current.value.items.some((book) => book.id === id)) return ok(current.value.items);
        const now = clock.now();
        const items = current.value.items.map((book) =>
          book.id === id ? { ...book, name: cleaned, updatedAt: now } : book,
        );
        const next = await commitBooks({ items, tombstones: current.value.tombstones });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    archiveBook(id) {
      return booksStorage.exclusive(async () => {
        const books = await ensureBooks();
        if (!books.ok) return books;
        if (!books.value.items.some((book) => book.id === id)) return ok(books.value.items);
        const now = clock.now();
        const items = books.value.items.map((book) =>
          book.id === id ? { ...book, archived: true, updatedAt: now } : book,
        );
        const saved = await commitBooks({ items, tombstones: books.value.tombstones });
        if (!saved.ok) return saved;
        const current = await ensure();
        if (!current.ok) return current;
        const reconciled = reconcileEntries(current.value.items, activeBookIds(items));
        const vocabNext = await commit({ items: reconciled, tombstones: current.value.tombstones });
        return vocabNext.ok ? ok(items) : vocabNext;
      });
    },
    reorderBooks(ids) {
      return booksStorage.exclusive(async () => {
        const current = await ensureBooks();
        if (!current.ok) return current;
        const orderedIds = ids.filter((id) => current.value.items.some((book) => book.id === id));
        const slot = new Map(orderedIds.map((id, index) => [id, index]));
        const items = current.value.items.map((book) =>
          slot.has(book.id) ? { ...book, sortOrder: slot.get(book.id) as number } : book,
        );
        const next = await commitBooks({ items, tombstones: current.value.tombstones });
        return next.ok ? ok(next.value.items) : next;
      });
    },
    async snapshotBooks() {
      const books = await ensureBooks();
      return books.ok ? ok([...books.value.items]) : books;
    },
    replaceBooksFromSync(books) {
      return booksStorage.exclusive(async () => {
        const current = await ensureBooks();
        if (!current.ok) return current;
        const merged = mergeWordBooks(current.value.items, normalizeWordBookList(books));
        const next = await commitBooks({ items: merged, tombstones: current.value.tombstones });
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
