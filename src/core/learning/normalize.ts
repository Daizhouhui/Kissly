import type {
  FavoriteItem,
  HistoryItem,
  SentenceFavorite,
  Tombstones,
  VocabularyMastery,
  WordEntry,
} from './types';

/**
 * Tolerant normalizers for learning data.
 *
 * They are shared by local KV repositories and the sync merge layer so a
 * malformed row (from old AsyncStorage data or another device's WebDAV file)
 * is repaired or dropped instead of crashing the app.
 */

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function finiteNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function clamp01(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(1, parsed));
}

function positive(value: unknown): number | undefined {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return parsed;
}

/** 0 is a valid resume point (user rewound to the start); only <0/NaN/missing are invalid. */
function nonNegative(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return parsed;
}

export function normalizeTombstones(raw: unknown): Tombstones {
  const record = asRecord(raw);
  if (!record) return {};
  const result: Tombstones = {};
  for (const [id, at] of Object.entries(record)) {
    if (!id) continue;
    const stamp = Number(at);
    if (Number.isFinite(stamp) && stamp > 0) result[id] = stamp;
  }
  return result;
}

export function mergeTombstones(local: Tombstones = {}, remote: Tombstones = {}): Tombstones {
  const result: Tombstones = { ...remote };
  for (const [id, at] of Object.entries(local)) {
    result[id] = Math.max(result[id] ?? 0, Number(at) || 0);
  }
  return result;
}

export function tombstonesChanged(a: Tombstones = {}, b: Tombstones = {}): boolean {
  const sortEntries = (value: Tombstones) =>
    Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
  return JSON.stringify(sortEntries(a)) !== JSON.stringify(sortEntries(b));
}

const MASTERY_VALUES = new Set<VocabularyMastery>([
  'new',
  'learning',
  'reviewing',
  'familiar',
  'known',
]);

export function isValidMastery(value: unknown): value is VocabularyMastery {
  return typeof value === 'string' && MASTERY_VALUES.has(value as VocabularyMastery);
}

function validMastery(value: unknown): VocabularyMastery {
  return isValidMastery(value) ? value : 'new';
}

export function normalizeVocabularyEntry(value: unknown): WordEntry | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const word = typeof raw.word === 'string' ? raw.word.trim().toLowerCase() : '';
  if (!word) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `w:${word}`;
  const createdAt = Number(raw.createdAt) || 0;
  return {
    id,
    word,
    lemma: nonEmptyString(raw.lemma),
    phoneticUs: nonEmptyString(raw.phoneticUs),
    phoneticUk: nonEmptyString(raw.phoneticUk),
    meaning: typeof raw.meaning === 'string' ? raw.meaning : '',
    sentence: typeof raw.sentence === 'string' ? raw.sentence : '',
    sentenceTranslation: nonEmptyString(raw.sentenceTranslation),
    videoId: typeof raw.videoId === 'string' ? raw.videoId : '',
    videoTitle: nonEmptyString(raw.videoTitle),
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
    aiDetail: nonEmptyString(raw.aiDetail),
    bookId: typeof raw.bookId === 'string' && raw.bookId.trim() ? raw.bookId.trim() : undefined,
  };
}

export function normalizeVocabularyList(raw: unknown): WordEntry[] {
  if (!Array.isArray(raw)) return [];
  const result: WordEntry[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const item = normalizeVocabularyEntry(value);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function normalizeSentence(value: unknown): SentenceFavorite | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const id = trimmedString(raw.id);
  const videoId = trimmedString(raw.videoId);
  const text = typeof raw.text === 'string' ? raw.text : '';
  if (!id || !videoId || !text) return null;
  return {
    id,
    videoId,
    videoTitle: nonEmptyString(raw.videoTitle) ?? videoId,
    videoAuthor: typeof raw.videoAuthor === 'string' ? raw.videoAuthor : '',
    thumbnail: nonEmptyString(raw.thumbnail),
    start: Number(raw.start) || 0,
    end: Number(raw.end) || 0,
    text,
    translation: nonEmptyString(raw.translation),
    savedAt: Number(raw.savedAt) || 0,
  };
}

export function normalizeSentenceList(raw: unknown): SentenceFavorite[] {
  if (!Array.isArray(raw)) return [];
  const result: SentenceFavorite[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const item = normalizeSentence(value);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function normalizeFavorite(value: unknown): FavoriteItem | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const videoId = trimmedString(raw.videoId);
  if (!videoId) return null;
  return {
    videoId,
    title: nonEmptyString(raw.title) ?? videoId,
    author: typeof raw.author === 'string' ? raw.author : '',
    thumbnail: nonEmptyString(raw.thumbnail),
    savedAt: Number(raw.savedAt) || 0,
    progress: raw.progress === undefined ? undefined : clamp01(raw.progress),
    duration: positive(raw.duration),
  };
}

export function normalizeFavoriteList(raw: unknown): FavoriteItem[] {
  if (!Array.isArray(raw)) return [];
  const result: FavoriteItem[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const item = normalizeFavorite(value);
    if (!item || seen.has(item.videoId)) continue;
    seen.add(item.videoId);
    result.push(item);
  }
  return result;
}

export function normalizeHistoryEntry(value: unknown): HistoryItem | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const videoId = trimmedString(raw.videoId);
  if (!videoId) return null;
  const lastWatchedAt = Number(raw.lastWatchedAt) || Number(raw.savedAt) || 0;
  const savedAt = Number(raw.savedAt) || lastWatchedAt;
  return {
    videoId,
    title: nonEmptyString(raw.title) ?? videoId,
    author: typeof raw.author === 'string' ? raw.author : '',
    thumbnail: nonEmptyString(raw.thumbnail),
    savedAt,
    lastWatchedAt,
    progress: clamp01(raw.progress),
    resumeAt: nonNegative(raw.resumeAt),
    duration: positive(raw.duration),
  };
}

export function normalizeHistoryList(raw: unknown): HistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const result: HistoryItem[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const item = normalizeHistoryEntry(value);
    if (!item || seen.has(item.videoId)) continue;
    seen.add(item.videoId);
    result.push(item);
  }
  return result;
}

export function finiteOr(value: unknown, fallback: number): number {
  return finiteNumber(value) ?? fallback;
}
