import type { Result } from '../foundation/result';
import type { Settings } from '../settings';
import type { FavoriteItem, HistoryItem, SentenceFavorite, WordBook, WordEntry } from '../learning';

/**
 * Contracts of the sync module.
 *
 * `Subscription` is a local structural copy of the library module shape (the
 * library module is built after sync in the dependency order); it matches the
 * legacy `src/core/types.ts` Subscription field-for-field.
 */

export type Subscription = {
  channelId: string;
  title: string;
  handle?: string;
  avatar?: string;
  group?: string;
  subscriberCount?: string;
  videoCount?: string;
  addedAt: number;
  /** Display order. Lower values come first; kept in sync across devices. */
  order?: number;
};

export type CollectionTombstones = Record<string, number>;

export type SyncTransportEntry = {
  data: Uint8Array;
  etag: string;
};

/**
 * WebDAV transport seam. `get` returns `null` when the file does not exist;
 * `etag` is empty when the server does not expose one. `put` sends `If-Match`
 * when `ifMatchEtag` is provided and fails with a conflict error on HTTP 412.
 *
 * Refinement over spec §6.1: the read result carries the ETag alongside the
 * bytes so the service can do conditional writes without a second request.
 */
export interface SyncTransport {
  get(path: string, signal?: AbortSignal): Promise<Result<SyncTransportEntry | null>>;
  put(
    path: string,
    data: Uint8Array,
    ifMatchEtag?: string,
    signal?: AbortSignal,
  ): Promise<Result<{ etag: string }>>;
  ensureFolder?(): Promise<Result<void>>;
  test?(): Promise<Result<void>>;
}

export type SyncedFavorite = {
  videoId: string;
  title: string;
  author: string;
  thumbnail?: string;
  savedAt: number;
};

export type FavoritesFile = {
  version: 2;
  updatedAt: number;
  items: SyncedFavorite[];
  deleted: CollectionTombstones;
};

export type SentencesFile = {
  version: 2;
  updatedAt: number;
  items: SentenceFavorite[];
  deleted: CollectionTombstones;
};

export type VocabularyFile = {
  version: 2;
  updatedAt: number;
  items: WordEntry[];
  deleted: CollectionTombstones;
  /** Word books (groups); optional so older app versions read the file without crashing. */
  books?: WordBook[];
};

export type SubscriptionsFile = {
  version: 2;
  updatedAt: number;
  orderUpdatedAt: number;
  items: Subscription[];
  deleted: CollectionTombstones;
};

export type ProgressItem = {
  videoId: string;
  title?: string;
  author?: string;
  thumbnail?: string;
  resumeAt?: number;
  duration?: number;
  progress: number;
  lastWatchedAt: number;
};

export type ProgressFile = {
  version: 1;
  updatedAt: number;
  items: ProgressItem[];
  deleted: CollectionTombstones;
};

export type SyncSettings = Pick<Settings, 'sourceLang' | 'targetLang' | 'learningLang'>;

export type SettingsStamps = Partial<Record<keyof SyncSettings, number>>;

export type SettingsFile = {
  version: 1 | 2;
  updatedAt: number;
  stamps?: SettingsStamps;
  settings?: Partial<Settings>;
};

export type CollectionSnapshot<T> = {
  items: T[];
  tombstones: CollectionTombstones;
};

export type SubscriptionSnapshot = {
  items: Subscription[];
  tombstones: CollectionTombstones;
  orderUpdatedAt: number;
};

export type SettingsSnapshot = {
  settings: Settings;
  stamps: SettingsStamps;
  updatedAt: number;
};

export type SyncCollectionSource<T> = {
  snapshot(): Promise<Result<CollectionSnapshot<T>>>;
  replaceFromSync(items: T[], tombstones: CollectionTombstones): Promise<Result<unknown>>;
};

export type SubscriptionSource = {
  snapshot(): Promise<Result<SubscriptionSnapshot>>;
  replaceFromSync(
    items: Subscription[],
    tombstones: CollectionTombstones,
    orderUpdatedAt: number,
  ): Promise<Result<unknown>>;
};

/** Word books ride alongside the vocabulary collection; no separate WebDAV file. */
export type BookCollectionSource = {
  snapshotBooks(): Promise<Result<WordBook[]>>;
  replaceBooksFromSync(books: WordBook[]): Promise<Result<unknown>>;
};

export type SettingsSource = {
  load(): Promise<Result<SettingsSnapshot>>;
  save(settings: Settings, stamps: SettingsStamps, updatedAt: number): Promise<Result<unknown>>;
};

export type SyncAdapter = {
  subscriptions: SubscriptionSource;
  favorites: SyncCollectionSource<FavoriteItem>;
  sentences: SyncCollectionSource<SentenceFavorite>;
  vocabulary: SyncCollectionSource<WordEntry>;
  vocabularyBooks: BookCollectionSource;
  history: SyncCollectionSource<HistoryItem>;
  settings: SettingsSource;
};

export type SyncFailureCategory =
  'subscriptions' | 'favorites' | 'sentences' | 'vocabulary' | 'history' | 'progress' | 'settings';

export type SyncSummary = {
  subscriptions: number;
  favorites: number;
  sentences: number;
  vocabulary: number;
  progress: number;
  settingsUpdated: boolean;
  updatedAt: number;
  /** Per-category failures kept for diagnostics; the sync still attempts the other channels. */
  failures?: Partial<Record<SyncFailureCategory, string>>;
};

export type SyncState = 'idle' | 'syncing' | 'ok' | 'error';

export type SyncStatus = {
  state: SyncState;
  message?: string;
  at?: number;
};

export const SYNC_FILES = {
  subscriptions: 'subscriptions.json',
  favorites: 'favorites.json',
  sentences: 'sentences.json',
  vocabulary: 'vocabulary.json',
  progress: 'progress.json',
  settings: 'settings.json',
} as const;
