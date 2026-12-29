/**
 * Data shapes of the learning module.
 *
 * These types mirror the legacy `src/core/types.ts` shapes field-for-field so
 * that AsyncStorage data and WebDAV files written by older app versions stay
 * readable (data compatibility is a hard constraint of the refactor).
 */

export type VocabularyMastery = 'new' | 'learning' | 'reviewing' | 'familiar' | 'known';

/** System default book id; the default book is never persisted as an entry. */
export const DEFAULT_BOOK_ID = 'default' as const;

/** Word book (grouping) entity. Soft-archived; entries are never deleted with it. */
export type WordBook = {
  /** Stable generated id, isolated from the vocabulary entry id namespace. */
  id: string;
  /** Display name (whitespace trimmed, capped at 80 chars). */
  name: string;
  createdAt: number;
  updatedAt: number;
  /** Display order slot; reserved for a future manual drag ordering. */
  sortOrder: number;
  note?: string;
  archived?: boolean;
};

/** Single vocabulary entry (globally unique by normalized word). */
export type WordEntry = {
  id: string;
  word: string;
  lemma?: string;
  phoneticUs?: string;
  phoneticUk?: string;
  meaning: string;
  sentence: string;
  sentenceTranslation?: string;
  videoId: string;
  videoTitle?: string;
  tokenStart?: number;
  tokenEnd?: number;
  createdAt: number;
  mastery: VocabularyMastery;
  reviewCount: number;
  dueAt: number;
  lastReviewedAt?: number;
  updatedAt?: number;
  /** Cached AI word detail (roots / collocations / examples). */
  aiDetail?: string;
  /** Owning book id; missing/empty/invalid means the default book. */
  bookId?: string;
};

export type SentenceFavorite = {
  /** Stable per video + cue start time. */
  id: string;
  videoId: string;
  videoTitle: string;
  videoAuthor: string;
  thumbnail?: string;
  start: number;
  end: number;
  text: string;
  translation?: string;
  savedAt: number;
};

export type FavoriteItem = {
  videoId: string;
  title: string;
  author: string;
  thumbnail?: string;
  savedAt: number;
  progress?: number;
  duration?: number;
};

export type HistoryItem = {
  videoId: string;
  title: string;
  author: string;
  thumbnail?: string;
  /** First time this video entered history; never rewritten. */
  savedAt: number;
  /** Last time progress was accepted; drives "recently watched". */
  lastWatchedAt: number;
  /** Furthest watched fraction, monotonic. */
  progress: number;
  /** Last playback position in seconds. */
  resumeAt?: number;
  duration?: number;
};

export type HistoryPatch = Partial<Omit<HistoryItem, 'videoId'>> & {
  videoId: string;
};

export type ReviewGrade = 'known' | 'fuzzy' | 'unknown';

export type ReviewResult = {
  mastery: VocabularyMastery;
  reviewCount: number;
  dueAt: number;
  lastReviewedAt: number;
};

export type VocabularySummary = {
  total: number;
  due: number;
  learning: number;
  known: number;
  new: number;
  reviewing?: number;
  familiar?: number;
};

/** Structural subset of the youtube-data `CueToken` type. */
export type CueTokenLike = {
  text: string;
  start: number;
  end: number;
};

/** Structural subset of the youtube-data `RawCue` / captions `Cue` type. */
export type CueLike = {
  text: string;
  tokens?: CueTokenLike[];
};

export type VocabularyWordToken = {
  text: string;
  index: number;
  start?: number;
  end?: number;
  isWord: boolean;
};

export type KaraokeState = 'past' | 'current' | 'future';

export type Tombstones = Record<string, number>;

export type ToggleResult = 'added' | 'removed' | 'limit';

export type CollectionSnapshot<T> = {
  items: T[];
  tombstones: Tombstones;
};

export const VOCABULARY_LIMIT = 2000;
export const SENTENCE_FAVORITE_LIMIT = 500;
export const HISTORY_LIMIT = 120;
