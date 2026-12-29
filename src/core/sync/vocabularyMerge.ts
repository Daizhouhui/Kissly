import type { VocabularyMastery, WordBook, WordEntry } from '../learning';
import { collectionPayloadChanged, mergeCollection, tombstonesChanged } from './merge';
import type { MergedCollection } from './merge';
import type { CollectionTombstones, VocabularyFile } from './types';

export const VOCABULARY_SYNC_LIMIT = 2000;

const MASTERY_VALUES = new Set<VocabularyMastery>([
  'new',
  'learning',
  'reviewing',
  'familiar',
  'known',
]);

function validMastery(value: unknown): VocabularyMastery {
  return typeof value === 'string' && MASTERY_VALUES.has(value as VocabularyMastery)
    ? (value as VocabularyMastery)
    : 'new';
}

export function normalizeVocabularyEntry(value: unknown): WordEntry | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const word = typeof raw.word === 'string' ? raw.word.trim().toLowerCase() : '';
  if (!word) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `w:${word}`;
  const createdAt = Number(raw.createdAt) || 0;
  return {
    id,
    word,
    lemma: typeof raw.lemma === 'string' && raw.lemma ? raw.lemma : undefined,
    phoneticUs: typeof raw.phoneticUs === 'string' && raw.phoneticUs ? raw.phoneticUs : undefined,
    phoneticUk: typeof raw.phoneticUk === 'string' && raw.phoneticUk ? raw.phoneticUk : undefined,
    meaning: typeof raw.meaning === 'string' ? raw.meaning : '',
    sentence: typeof raw.sentence === 'string' ? raw.sentence : '',
    sentenceTranslation:
      typeof raw.sentenceTranslation === 'string' && raw.sentenceTranslation
        ? raw.sentenceTranslation
        : undefined,
    videoId: typeof raw.videoId === 'string' ? raw.videoId : '',
    videoTitle: typeof raw.videoTitle === 'string' && raw.videoTitle ? raw.videoTitle : undefined,
    tokenStart:
      typeof raw.tokenStart === 'number' && Number.isFinite(raw.tokenStart)
        ? raw.tokenStart
        : undefined,
    tokenEnd:
      typeof raw.tokenEnd === 'number' && Number.isFinite(raw.tokenEnd) ? raw.tokenEnd : undefined,
    createdAt,
    mastery: validMastery(raw.mastery),
    reviewCount: Math.max(0, Math.floor(Number(raw.reviewCount) || 0)),
    dueAt: Number(raw.dueAt) || createdAt,
    lastReviewedAt:
      typeof raw.lastReviewedAt === 'number' && Number.isFinite(raw.lastReviewedAt)
        ? raw.lastReviewedAt
        : undefined,
    updatedAt: Number(raw.updatedAt) || createdAt,
    aiDetail: typeof raw.aiDetail === 'string' && raw.aiDetail ? raw.aiDetail : undefined,
    bookId: typeof raw.bookId === 'string' && raw.bookId.trim() ? raw.bookId.trim() : undefined,
  };
}

function normalizeList(items: unknown): WordEntry[] {
  if (!Array.isArray(items)) return [];
  const result: WordEntry[] = [];
  const seen = new Set<string>();
  for (const value of items) {
    const item = normalizeVocabularyEntry(value);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function mergeVocabulary(
  local: WordEntry[],
  remote: unknown,
  localDeleted: CollectionTombstones = {},
  remoteDeleted: CollectionTombstones = {},
): MergedCollection<WordEntry> {
  return mergeCollection<WordEntry>({
    local,
    remote: normalizeList(remote),
    localDeleted,
    remoteDeleted,
    idOf: (item) => item.id,
    timeOf: (item) => Math.max(item.updatedAt ?? 0, item.createdAt ?? 0),
    limit: VOCABULARY_SYNC_LIMIT,
  });
}

function shapeOf(item: WordEntry) {
  return {
    id: item.id,
    word: item.word,
    lemma: item.lemma ?? '',
    phoneticUs: item.phoneticUs ?? '',
    phoneticUk: item.phoneticUk ?? '',
    meaning: item.meaning,
    sentence: item.sentence,
    sentenceTranslation: item.sentenceTranslation ?? '',
    videoId: item.videoId,
    videoTitle: item.videoTitle ?? '',
    tokenStart: item.tokenStart ?? null,
    tokenEnd: item.tokenEnd ?? null,
    createdAt: item.createdAt,
    mastery: item.mastery,
    reviewCount: item.reviewCount,
    dueAt: item.dueAt,
    lastReviewedAt: item.lastReviewedAt ?? null,
    updatedAt: item.updatedAt ?? item.createdAt,
    aiDetail: item.aiDetail ?? '',
    bookId: item.bookId ?? '',
  };
}

export function vocabularyPayloadChanged(
  merged: MergedCollection<WordEntry>,
  remote: VocabularyFile | undefined | null,
): boolean {
  return collectionPayloadChanged(merged, remote, shapeOf);
}

export function vocabularyLocalChanged(
  local: WordEntry[],
  localDeleted: CollectionTombstones,
  merged: MergedCollection<WordEntry>,
): boolean {
  if (JSON.stringify(local.map(shapeOf)) !== JSON.stringify(merged.items.map(shapeOf))) {
    return true;
  }
  return tombstonesChanged(localDeleted, merged.tombstones);
}

export function vocabularyPayload(
  merged: MergedCollection<WordEntry>,
  updatedAt: number,
  books?: WordBook[],
): VocabularyFile {
  const payload: VocabularyFile = {
    version: 2,
    updatedAt,
    items: merged.items,
    deleted: merged.tombstones,
  };
  if (books && books.length > 0) payload.books = books;
  return payload;
}

function normalizeBook(value: unknown): WordBook | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const createdAt = Number(raw.createdAt);
  const updatedAt = Number(raw.updatedAt);
  const sortOrder = Number(raw.sortOrder);
  return {
    id,
    name:
      typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : `Book ${id}`,
    createdAt: Number.isFinite(createdAt) ? createdAt : 0,
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : createdAt,
    sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
    note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim() : undefined,
    archived: raw.archived === true,
  };
}

function normalizeBookList(raw: unknown): WordBook[] {
  if (!Array.isArray(raw)) return [];
  const result: WordBook[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const book = normalizeBook(value);
    if (!book || seen.has(book.id)) continue;
    seen.add(book.id);
    result.push(book);
  }
  return result;
}

/** LWW union by book id: newer `updatedAt` wins; ties keep the incoming record. */
export function mergeVocabularyBooks(local: WordBook[] = [], remote: unknown): WordBook[] {
  const byId = new Map<string, WordBook>();
  const put = (book: WordBook) => {
    const existing = byId.get(book.id);
    if (!existing || (book.updatedAt ?? 0) >= (existing.updatedAt ?? 0)) byId.set(book.id, book);
  };
  for (const book of normalizeBookList(remote)) put(book);
  for (const book of local) put(book);
  return Array.from(byId.values());
}

function bookShape(book: WordBook) {
  return {
    id: book.id,
    name: book.name,
    createdAt: book.createdAt,
    updatedAt: book.updatedAt,
    sortOrder: book.sortOrder,
    note: book.note ?? '',
    archived: book.archived === true,
  };
}

/** True when the merged book set differs from the books already on the server. */
export function vocabularyBooksPayloadChanged(
  mergedBooks: WordBook[],
  remote: VocabularyFile | null | undefined,
): boolean {
  const remoteBooks = normalizeBookList(remote?.books);
  if (remoteBooks.length !== mergedBooks.length) return true;
  const sortIds = (books: WordBook[]) => [...books].sort((a, b) => a.id.localeCompare(b.id));
  return (
    JSON.stringify(sortIds(mergedBooks).map(bookShape)) !==
    JSON.stringify(sortIds(remoteBooks).map(bookShape))
  );
}

/** True when local books differ from the merged book set. */
export function vocabularyBooksLocalChanged(
  localBooks: WordBook[],
  mergedBooks: WordBook[],
): boolean {
  return (
    JSON.stringify([...localBooks].sort((a, b) => a.id.localeCompare(b.id)).map(bookShape)) !==
    JSON.stringify([...mergedBooks].sort((a, b) => a.id.localeCompare(b.id)).map(bookShape))
  );
}
