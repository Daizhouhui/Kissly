import { DEFAULT_BOOK_ID, type WordBook } from './types';

/**
 * Pure normalizers and merge helpers for the word-book (grouping) entity.
 *
 * Shared by the local KV repository and the sync merge layer so a malformed
 * book row (from old AsyncStorage data or another device's WebDAV file) is
 * repaired or dropped instead of crashing the app.
 */

export const BOOKS_STORAGE_KEY = 'learning.books.v1';

export const MAX_BOOK_NAME_LENGTH = 80;

/** Sorting slot is reserved for a future manual drag ordering; default order is createdAt. */
export const BOOKS_DEFAULT_SORT_ORDER = 0;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** Stable generated id, isolated from the vocabulary entry id namespace. */
export function newBookId(): string {
  return `book:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Trim, collapse whitespace, strip filesystem-illegal characters and cap at 80
 * chars. Returns an empty string when the name has no visible characters; the
 * repository rejects an empty name on create/rename.
 */
export function normalizeBookName(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_BOOK_NAME_LENGTH);
}

function finiteNonNegative(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function normalizeWordBook(raw: unknown): WordBook | null {
  const record = asRecord(raw);
  if (!record) return null;
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  if (!id || id === DEFAULT_BOOK_ID) return null;
  const createdAt = finiteNonNegative(record.createdAt) ?? 0;
  const updatedAt = finiteNonNegative(record.updatedAt) ?? createdAt;
  const sortOrder = finiteNonNegative(record.sortOrder) ?? BOOKS_DEFAULT_SORT_ORDER;
  const note =
    typeof record.note === 'string' && record.note.trim() ? record.note.trim() : undefined;
  return {
    id,
    name: normalizeBookName(record.name) || `Book ${id}`,
    createdAt,
    updatedAt,
    sortOrder,
    note,
    archived: record.archived === true,
  };
}

export function normalizeWordBookList(raw: unknown): WordBook[] {
  if (!Array.isArray(raw)) return [];
  const result: WordBook[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const book = normalizeWordBook(value);
    if (!book || seen.has(book.id)) continue;
    seen.add(book.id);
    result.push(book);
  }
  return result;
}

/** Trimmed non-empty book id, or undefined when the input is empty/invalid. */
export function normalizeBookId(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

/**
 * Resolve an entry's bookId against the currently active (non-archived) books.
 * Missing, empty, unknown or archived-book ids resolve to the default book
 * (stored as `undefined`), without dropping the entry.
 */
export function resolveBookId(
  bookId: unknown,
  activeBookIds: ReadonlySet<string>,
): string | undefined {
  const id = normalizeBookId(bookId);
  if (!id) return undefined;
  return activeBookIds.has(id) ? id : undefined;
}

/**
 * LWW union by book id: newer `updatedAt` wins; ties keep the incoming record.
 * Soft-archived books are kept so the archive state propagates over WebDAV.
 */
export function mergeWordBooks(local: WordBook[] = [], remote: unknown): WordBook[] {
  const byId = new Map<string, WordBook>();
  const put = (book: WordBook) => {
    const existing = byId.get(book.id);
    if (!existing || (book.updatedAt ?? 0) >= (existing.updatedAt ?? 0)) byId.set(book.id, book);
  };
  for (const book of normalizeWordBookList(remote)) put(book);
  for (const book of local) put(book);
  return Array.from(byId.values());
}

function sortedById(books: WordBook[]): WordBook[] {
  return [...books].sort((a, b) => a.id.localeCompare(b.id));
}

/** Shape equality for local-vs-merged change detection (order-insensitive). */
export function booksChanged(a: WordBook[] = [], b: WordBook[] = []): boolean {
  return JSON.stringify(sortedById(a)) !== JSON.stringify(sortedById(b));
}
