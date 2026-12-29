import { createManualClock } from '../../foundation/clock';
import { createMemoryKeyValueStore, type KeyValueStore } from '../../foundation/kv';
import type { Result } from '../../foundation/result';
import {
  createVocabularyRepository,
  createWordEntry,
  normalizeBookName,
  normalizeWordBookList,
  resolveBookId,
  VOCABULARY_LIMIT,
  type WordBook,
  type WordEntry,
} from '../index';
import { mergeWordBooks } from '../wordBooks';

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw result.error;
  return result.value;
}

function word(wordText: string, now = 1000, bookId?: string): WordEntry {
  const entry = createWordEntry({
    word: wordText,
    meaning: `${wordText} meaning`,
    videoId: 'v1',
    now,
  });
  return bookId ? { ...entry, bookId } : entry;
}

function buildRepo(kv: KeyValueStore, clock = createManualClock(1000)) {
  return createVocabularyRepository({ kv, clock });
}

describe('learning/wordBooks pure functions', () => {
  it('normalizes names: trim, strip illegal chars, cap 80, empty stays empty', () => {
    expect(normalizeBookName('  My Book  ')).toBe('My Book');
    expect(normalizeBookName('a/b\\c*d?e')).toBe('a_b_c_d_e');
    expect(normalizeBookName('   ')).toBe('');
    expect(normalizeBookName('x'.repeat(100)).length).toBe(80);
  });

  it('normalizes book rows: drops null/dup/empty id, fixes numeric fields', () => {
    const books = normalizeWordBookList([
      null,
      { id: '', name: 'No id' },
      { id: 'b1', name: 'One', createdAt: 'x', updatedAt: 5, archived: 'yes' },
      { id: 'b1', name: 'Dup' },
      { id: 'b2', name: 'Two', createdAt: 20, updatedAt: 30 },
    ]);
    expect(books.map((book) => book.id)).toEqual(['b1', 'b2']);
    expect(books[0].createdAt).toBe(0);
    expect(books[0].archived).toBe(false);
  });

  it('resolves only active book ids; empty/unknown/archived fall back to default', () => {
    const active = new Set(['b1']);
    expect(resolveBookId('b1', active)).toBe('b1');
    expect(resolveBookId('', active)).toBeUndefined();
    expect(resolveBookId('missing', active)).toBeUndefined();
    expect(resolveBookId(undefined, active)).toBeUndefined();
  });

  it('merges books by LWW on updatedAt', () => {
    const local: WordBook[] = [
      { id: 'b1', name: 'Local', createdAt: 10, updatedAt: 20, sortOrder: 0 },
      { id: 'b2', name: 'Local B', createdAt: 10, updatedAt: 20, sortOrder: 0 },
    ];
    const remote = [
      { id: 'b1', name: 'Remote Newer', createdAt: 10, updatedAt: 40 },
      { id: 'b3', name: 'Remote C', createdAt: 10, updatedAt: 10 },
    ];
    const merged = mergeWordBooks(local, remote);
    expect(new Set(merged.map((book) => book.id))).toEqual(new Set(['b1', 'b2', 'b3']));
    expect(merged.find((book) => book.id === 'b1')?.name).toBe('Remote Newer');
  });
});

describe('learning/wordBooks repository ports', () => {
  it('creates, renames and lists active books; empty name rejected; duplicates allowed', async () => {
    const repo = buildRepo(createMemoryKeyValueStore());
    const first = unwrap(await repo.addBook({ name: '  Vocab ' }));
    expect(first.map((book) => book.name)).toEqual(['Vocab']);
    const second = unwrap(await repo.addBook({ name: 'Vocab' }));
    expect(second.map((book) => book.name)).toEqual(['Vocab', 'Vocab']);

    const renamed = unwrap(await repo.renameBook(first[0].id, '  Studying '));
    expect(renamed[0].name).toBe('Studying');

    const bad = await repo.addBook({ name: '   ' });
    expect(bad.ok).toBe(false);

    const listed = unwrap(await repo.listBooks());
    expect(new Set(listed.map((book) => book.name))).toEqual(new Set(['Studying', 'Vocab']));
  });

  it('groups entries by book and moves them back to the default book on archive', async () => {
    const repo = buildRepo(createMemoryKeyValueStore());
    const book = unwrap(await repo.addBook({ name: 'Phrases' }));
    const bookId = book[0].id;

    const added = unwrap(await repo.add(word('apple', 1000, bookId)));
    expect(added[0].bookId).toBe(bookId);

    await repo.add(word('banana', 1000));

    const inBook = unwrap(await repo.listByBook(bookId));
    expect(inBook.map((item) => item.word)).toEqual(['apple']);
    const defaultBook = unwrap(await repo.listByBook(undefined));
    expect(defaultBook.map((item) => item.word)).toEqual(['banana']);

    const archived = unwrap(await repo.archiveBook(bookId));
    expect(archived[0].archived).toBe(true);

    const afterArchive = unwrap(await repo.list());
    expect(afterArchive.every((item) => item.bookId === undefined)).toBe(true);
    const defaultAfter = unwrap(await repo.listByBook(undefined));
    expect(defaultAfter.map((item) => item.word).sort()).toEqual(['apple', 'banana']);
    const active = unwrap(await repo.listBooks());
    expect(active).toEqual([]);
  });

  it('rejects moving an entry into an unknown or archived book', async () => {
    const repo = buildRepo(createMemoryKeyValueStore());
    await repo.add(word('apple'));
    const bad = await repo.update('w:apple', { bookId: 'missing' });
    expect(bad.ok).toBe(false);
  });

  it('drops dangling bookIds after reload and on replaceFromSync', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = buildRepo(kv);
    await repo.add(word('apple', 1000, 'ghost-book'));

    const reloaded = buildRepo(kv);
    const listed = unwrap(await reloaded.list());
    expect(listed[0].bookId).toBeUndefined();

    const synced = unwrap(await reloaded.replaceFromSync([word('cherry', 10, 'also-ghost')], {}));
    expect(synced[0].bookId).toBeUndefined();
  });

  it('importLegacy keeps entries and tombstones without leaking dangling bookIds', async () => {
    const repo = buildRepo(createMemoryKeyValueStore());
    const legacy = {
      vocabulary: [{ word: 'apple', meaning: 'x', videoId: 'v', createdAt: 10, bookId: 'ghost' }],
      vocabularyTombstones: { 'w:removed': 5 },
    };
    const imported = unwrap(await repo.importLegacy(legacy));
    expect(imported.length).toBe(1);
    const listed = unwrap(await repo.list());
    expect(listed[0].bookId).toBeUndefined();
    const snapshot = unwrap(await repo.snapshot());
    expect(snapshot.tombstones).toEqual({ 'w:removed': 5 });
  });

  it('keeps the vocabulary item limit unchanged', async () => {
    expect(VOCABULARY_LIMIT).toBe(2000);
  });
});

describe('learning/wordBooks reorder', () => {
  it('assigns sortOrder slots for listed active books', async () => {
    const repo = buildRepo(createMemoryKeyValueStore());
    const a = unwrap(await repo.addBook({ name: 'A' }));
    const b = unwrap(await repo.addBook({ name: 'B' }));
    const c = unwrap(await repo.addBook({ name: 'C' }));
    const lastId = (list: WordBook[]) => list[list.length - 1].id;
    const [idA, idB, idC] = [lastId(a), lastId(b), lastId(c)];
    const reordered = unwrap(await repo.reorderBooks([idC, idA, idB]));
    const byId = new Map(reordered.map((book) => [book.id, book.sortOrder]));
    expect(byId.get(idC)).toBe(0);
    expect(byId.get(idA)).toBe(1);
    expect(byId.get(idB)).toBe(2);
  });
});
