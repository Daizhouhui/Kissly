import { systemClock, type Clock, delay } from '../foundation/clock';
import { createSerialQueue } from '../foundation/serialQueue';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, toAppError, type Result } from '../foundation/result';
import type { FavoriteItem, HistoryItem, SentenceFavorite, WordBook, WordEntry } from '../learning';
import {
  favoritesLocalChanged,
  favoritesPayload,
  favoritesPayloadChanged,
  mergeFavorites,
} from './favoritesMerge';
import {
  applyProgressToHistory,
  mergeProgress,
  progressFromHistory,
  progressLocalChanged,
  progressPayload,
  progressPayloadChanged,
  type MergedProgress,
} from './progressMerge';
import {
  mergeSentences,
  sentencesLocalChanged,
  sentencesPayload,
  sentencesPayloadChanged,
} from './sentencesMerge';
import { mergeSettings, pickSyncedSettings, settingsFileChanged } from './settingsMerge';
import {
  localSubscriptionChanged,
  mergeSubscriptions,
  subscriptionPayloadChanged,
} from './subscriptionsMerge';
import { decodeUtf8, encodeUtf8, isSyncConflictError } from './transport';
import {
  SYNC_FILES,
  type CollectionSnapshot,
  type CollectionTombstones,
  type FavoritesFile,
  type ProgressFile,
  type SentencesFile,
  type SettingsFile,
  type SettingsSnapshot,
  type SettingsStamps,
  type SyncFailureCategory,
  type SyncSettings,
  type Subscription,
  type SubscriptionSnapshot,
  type SubscriptionsFile,
  type SyncAdapter,
  type SyncStatus,
  type SyncSummary,
  type SyncTransport,
  type SyncTransportEntry,
  type VocabularyFile,
} from './types';
import {
  mergeVocabulary,
  mergeVocabularyBooks,
  vocabularyBooksLocalChanged,
  vocabularyBooksPayloadChanged,
  vocabularyLocalChanged,
  vocabularyPayload,
  vocabularyPayloadChanged,
} from './vocabularyMerge';

const HISTORY_SYNC_LIMIT = 120;
/** Total GET→merge→PUT attempts per file before a 412 is surfaced to the caller. */
const SYNC_CONFLICT_ROUNDS = 3;

function parseJsonBytes<T>(entry: SyncTransportEntry | null): Result<T | null> {
  if (!entry) return ok(null);
  const text = decodeUtf8(entry.data);
  if (!text.trim()) return ok(null);
  try {
    return ok(JSON.parse(text) as T);
  } catch (error) {
    return err(
      AppError.parse('WebDAV file is not valid JSON', {
        code: 'webdav-json',
        retryable: false,
        cause: error,
      }),
    );
  }
}

function serializeJson(value: unknown): Uint8Array {
  return encodeUtf8(JSON.stringify(value));
}

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw AppError.cancelled('Sync cancelled', { code: 'sync-cancelled', retryable: false });
  }
}

/** Exponential backoff between 412 retry rounds; skipped immediately when base is 0. */
async function conflictBackoff(clock: Clock, baseMs: number, round: number): Promise<void> {
  if (baseMs <= 0) return;
  await delay(baseMs * 2 ** (round - 1), clock);
}

type CollectionMergeResult<TItem> = {
  items: TItem[];
  tombstones: CollectionTombstones;
};

type CollectionFileShape<TItem> = {
  version?: number;
  updatedAt?: number;
  items?: TItem[];
  deleted?: CollectionTombstones;
};

type CollectionSyncParams<TItem, TFile extends CollectionFileShape<TItem>> = {
  transport: SyncTransport;
  path: string;
  clock: Clock;
  signal?: AbortSignal;
  backoffMs: number;
  readLocal: () => Promise<Result<CollectionSnapshot<TItem>>>;
  writeLocal: (items: TItem[], tombstones: CollectionTombstones) => Promise<Result<unknown>>;
  merge: (
    local: TItem[],
    remote: unknown,
    localDeleted: CollectionTombstones,
    remoteDeleted: CollectionTombstones,
  ) => CollectionMergeResult<TItem>;
  payloadChanged: (merged: CollectionMergeResult<TItem>, remote: TFile | null) => boolean;
  localChanged: (
    local: TItem[],
    localDeleted: CollectionTombstones,
    merged: CollectionMergeResult<TItem>,
  ) => boolean;
  payload: (merged: CollectionMergeResult<TItem>, updatedAt: number) => TFile;
};

async function syncCollectionFile<TItem, TFile extends CollectionFileShape<TItem>>(
  params: CollectionSyncParams<TItem, TFile>,
): Promise<Result<number>> {
  const local = await params.readLocal();
  if (!local.ok) return local;

  let finalMerged: CollectionMergeResult<TItem>;
  let etag = '';
  let remoteFile: TFile | null = null;

  // Round loop: a 412 means another device wrote between our GET and PUT. Re-read
  // both sides and re-merge instead of overwriting its newer items; retry up to
  // SYNC_CONFLICT_ROUNDS times before surfacing the conflict.
  for (let round = 1; round <= SYNC_CONFLICT_ROUNDS; round += 1) {
    checkCancelled(params.signal);
    const remoteRead = await params.transport.get(params.path, params.signal);
    if (!remoteRead.ok) return remoteRead;
    const remoteParsed = parseJsonBytes<TFile>(remoteRead.value);
    if (!remoteParsed.ok) return remoteParsed;
    remoteFile = remoteParsed.value;
    etag = remoteRead.value?.etag ?? '';

    finalMerged = params.merge(
      local.value.items,
      remoteFile?.items,
      local.value.tombstones,
      remoteFile?.deleted ?? {},
    );

    if (remoteFile && !params.payloadChanged(finalMerged, remoteFile)) break;

    const putResult = await params.transport.put(
      params.path,
      serializeJson(params.payload(finalMerged, params.clock.now())),
      etag || undefined,
      params.signal,
    );
    if (putResult.ok) break;
    if (!isSyncConflictError(putResult.error) || round === SYNC_CONFLICT_ROUNDS) return putResult;
    await conflictBackoff(params.clock, params.backoffMs, round);
    const latest = await params.readLocal();
    if (!latest.ok) return latest;
    local.value = latest.value;
  }

  // The server copy is the baseline; the latest local state may contain edits
  // made after the initial snapshot. Merge once more before replacing local so
  // a concurrent add/delete is never dropped.
  const latest = await params.readLocal();
  if (!latest.ok) return latest;
  const applied = params.merge(
    latest.value.items,
    finalMerged!.items,
    latest.value.tombstones,
    finalMerged!.tombstones,
  );
  if (params.localChanged(latest.value.items, latest.value.tombstones, applied)) {
    const written = await params.writeLocal(applied.items, applied.tombstones);
    if (!written.ok) return written;
  }
  return ok(applied.items.length);
}

async function syncSubscriptionsFile(params: {
  transport: SyncTransport;
  clock: Clock;
  signal?: AbortSignal;
  backoffMs: number;
  readLocal: () => Promise<Result<SubscriptionSnapshot>>;
  writeLocal: (
    items: Subscription[],
    tombstones: CollectionTombstones,
    orderUpdatedAt: number,
  ) => Promise<Result<unknown>>;
}): Promise<Result<number>> {
  const path = SYNC_FILES.subscriptions;
  const local = await params.readLocal();
  if (!local.ok) return local;

  let finalMerged: ReturnType<typeof mergeSubscriptions>;
  let remoteFile: SubscriptionsFile | null = null;
  let etag = '';

  for (let round = 1; round <= SYNC_CONFLICT_ROUNDS; round += 1) {
    checkCancelled(params.signal);
    const remoteRead = await params.transport.get(path, params.signal);
    if (!remoteRead.ok) return remoteRead;
    const remoteParsed = parseJsonBytes<SubscriptionsFile>(remoteRead.value);
    if (!remoteParsed.ok) return remoteParsed;
    remoteFile = remoteParsed.value;
    const remoteItems = Array.isArray(remoteFile?.items) ? remoteFile.items : [];
    const remoteDeleted = remoteFile?.deleted ?? {};
    etag = remoteRead.value?.etag ?? '';

    finalMerged = mergeSubscriptions(
      local.value.items,
      remoteItems,
      local.value.tombstones,
      remoteDeleted,
      local.value.orderUpdatedAt,
      remoteFile?.orderUpdatedAt ?? remoteFile?.updatedAt ?? 0,
    );

    const payloadOf = (merged: typeof finalMerged): SubscriptionsFile => ({
      version: 2,
      updatedAt: params.clock.now(),
      orderUpdatedAt: merged.orderUpdatedAt,
      items: merged.items,
      deleted: merged.tombstones,
    });

    if (remoteFile && !subscriptionPayloadChanged(finalMerged, remoteFile)) break;

    const putResult = await params.transport.put(
      path,
      serializeJson(payloadOf(finalMerged)),
      etag || undefined,
      params.signal,
    );
    if (putResult.ok) break;
    if (!isSyncConflictError(putResult.error) || round === SYNC_CONFLICT_ROUNDS) return putResult;
    await conflictBackoff(params.clock, params.backoffMs, round);
    const latest = await params.readLocal();
    if (!latest.ok) return latest;
    local.value = latest.value;
  }

  const latest = await params.readLocal();
  if (!latest.ok) return latest;
  const applied = mergeSubscriptions(
    latest.value.items,
    finalMerged!.items,
    latest.value.tombstones,
    finalMerged!.tombstones,
    latest.value.orderUpdatedAt,
    finalMerged!.orderUpdatedAt,
  );
  if (
    localSubscriptionChanged(
      latest.value.items,
      latest.value.tombstones,
      latest.value.orderUpdatedAt,
      applied,
    )
  ) {
    const written = await params.writeLocal(
      applied.items,
      applied.tombstones,
      applied.orderUpdatedAt,
    );
    if (!written.ok) return written;
  }
  return ok(applied.items.length);
}

async function syncProgressFile(params: {
  transport: SyncTransport;
  clock: Clock;
  signal?: AbortSignal;
  backoffMs: number;
  readLocal: () => Promise<Result<CollectionSnapshot<HistoryItem>>>;
  writeLocal: (items: HistoryItem[], tombstones: CollectionTombstones) => Promise<Result<unknown>>;
}): Promise<Result<number>> {
  const path = SYNC_FILES.progress;
  const local = await params.readLocal();
  if (!local.ok) return local;
  const now = params.clock.now();

  let finalMerged: MergedProgress;
  let remoteFile: ProgressFile | null = null;
  let etag = '';

  for (let round = 1; round <= SYNC_CONFLICT_ROUNDS; round += 1) {
    checkCancelled(params.signal);
    const remoteRead = await params.transport.get(path, params.signal);
    if (!remoteRead.ok) return remoteRead;
    const remoteParsed = parseJsonBytes<ProgressFile>(remoteRead.value);
    if (!remoteParsed.ok) return remoteParsed;
    remoteFile = remoteParsed.value;
    etag = remoteRead.value?.etag ?? '';

    finalMerged = mergeProgress(
      progressFromHistory(local.value.items, now),
      remoteFile?.items,
      local.value.tombstones,
      remoteFile?.deleted ?? {},
    );

    if (remoteFile && !progressPayloadChanged(finalMerged, remoteFile)) break;

    const putResult = await params.transport.put(
      path,
      serializeJson(progressPayload(finalMerged, now)),
      etag || undefined,
      params.signal,
    );
    if (putResult.ok) break;
    if (!isSyncConflictError(putResult.error) || round === SYNC_CONFLICT_ROUNDS) return putResult;
    await conflictBackoff(params.clock, params.backoffMs, round);
    const latest = await params.readLocal();
    if (!latest.ok) return latest;
    local.value = latest.value;
  }

  const latest = await params.readLocal();
  if (!latest.ok) return latest;
  const applied = mergeProgress(
    progressFromHistory(latest.value.items, params.clock.now()),
    finalMerged!.items,
    latest.value.tombstones,
    finalMerged!.tombstones,
  );
  if (progressLocalChanged(latest.value.items, latest.value.tombstones, applied)) {
    const history = applyProgressToHistory(
      latest.value.items,
      applied,
      params.clock.now(),
      HISTORY_SYNC_LIMIT,
    );
    const written = await params.writeLocal(history, applied.tombstones);
    if (!written.ok) return written;
  }
  return ok(applied.items.length);
}

async function syncVocabularyFile(params: {
  transport: SyncTransport;
  clock: Clock;
  signal?: AbortSignal;
  backoffMs: number;
  readLocal: () => Promise<Result<CollectionSnapshot<WordEntry>>>;
  writeLocal: (items: WordEntry[], tombstones: CollectionTombstones) => Promise<Result<unknown>>;
  readLocalBooks: () => Promise<Result<WordBook[]>>;
  writeLocalBooks: (books: WordBook[]) => Promise<Result<unknown>>;
}): Promise<Result<number>> {
  const path = SYNC_FILES.vocabulary;
  const local = await params.readLocal();
  if (!local.ok) return local;
  const localBooksResult = await params.readLocalBooks();
  if (!localBooksResult.ok) return localBooksResult;
  let localBooks = localBooksResult.value;

  let finalMerged: ReturnType<typeof mergeVocabulary>;
  let finalMergedBooks: WordBook[];
  let remoteFile: VocabularyFile | null = null;
  let etag = '';

  for (let round = 1; round <= SYNC_CONFLICT_ROUNDS; round += 1) {
    checkCancelled(params.signal);
    const remoteRead = await params.transport.get(path, params.signal);
    if (!remoteRead.ok) return remoteRead;
    const remoteParsed = parseJsonBytes<VocabularyFile>(remoteRead.value);
    if (!remoteParsed.ok) return remoteParsed;
    remoteFile = remoteParsed.value;
    etag = remoteRead.value?.etag ?? '';

    finalMerged = mergeVocabulary(
      local.value.items,
      remoteFile?.items,
      local.value.tombstones,
      remoteFile?.deleted ?? {},
    );
    finalMergedBooks = mergeVocabularyBooks(localBooks, remoteFile?.books);

    const changed =
      vocabularyPayloadChanged(finalMerged, remoteFile) ||
      vocabularyBooksPayloadChanged(finalMergedBooks, remoteFile);
    if (remoteFile && !changed) break;

    const putResult = await params.transport.put(
      path,
      serializeJson(vocabularyPayload(finalMerged, params.clock.now(), finalMergedBooks)),
      etag || undefined,
      params.signal,
    );
    if (putResult.ok) break;
    if (!isSyncConflictError(putResult.error) || round === SYNC_CONFLICT_ROUNDS) return putResult;
    await conflictBackoff(params.clock, params.backoffMs, round);
    const latest = await params.readLocal();
    if (!latest.ok) return latest;
    local.value = latest.value;
    const latestBooks = await params.readLocalBooks();
    if (!latestBooks.ok) return latestBooks;
    localBooks = latestBooks.value;
  }

  const latest = await params.readLocal();
  if (!latest.ok) return latest;
  const applied = mergeVocabulary(
    latest.value.items,
    finalMerged!.items,
    latest.value.tombstones,
    finalMerged!.tombstones,
  );
  const latestBooks = await params.readLocalBooks();
  if (!latestBooks.ok) return latestBooks;
  const appliedBooks = mergeVocabularyBooks(latestBooks.value, finalMergedBooks!);

  if (vocabularyLocalChanged(latest.value.items, latest.value.tombstones, applied)) {
    const written = await params.writeLocal(applied.items, applied.tombstones);
    if (!written.ok) return written;
  }
  if (vocabularyBooksLocalChanged(latestBooks.value, appliedBooks)) {
    const written = await params.writeLocalBooks(appliedBooks);
    if (!written.ok) return written;
  }
  return ok(applied.items.length);
}

async function syncSettingsFile(params: {
  transport: SyncTransport;
  clock: Clock;
  signal?: AbortSignal;
  backoffMs: number;
  readLocal: () => Promise<Result<SettingsSnapshot>>;
  writeLocal: (
    settings: SettingsSnapshot['settings'],
    stamps: SettingsSnapshot['stamps'],
    updatedAt: number,
  ) => Promise<Result<unknown>>;
}): Promise<Result<boolean>> {
  const path = SYNC_FILES.settings;
  const local = await params.readLocal();
  if (!local.ok) return local;

  let merged = mergeSettings(
    local.value.settings,
    local.value.stamps,
    local.value.updatedAt,
    undefined,
    undefined,
    0,
  );
  let uploaded = false;

  for (let round = 1; round <= SYNC_CONFLICT_ROUNDS; round += 1) {
    checkCancelled(params.signal);
    const remoteRead = await params.transport.get(path, params.signal);
    if (!remoteRead.ok) return remoteRead;
    const remoteParsed = parseJsonBytes<SettingsFile>(remoteRead.value);
    if (!remoteParsed.ok) return remoteParsed;
    const remoteFile = remoteParsed.value;
    const etag = remoteRead.value?.etag ?? '';

    const latest = await params.readLocal();
    if (!latest.ok) return latest;
    merged = mergeSettings(
      latest.value.settings,
      latest.value.stamps,
      latest.value.updatedAt,
      remoteFile?.settings,
      remoteFile?.stamps,
      Number(remoteFile?.updatedAt) || 0,
    );
    // Keep the union locally even if the upload below fails: the next sync can
    // still push it, and the user sees the newest of both devices right away.
    const savedLocal = await params.writeLocal(merged.settings, merged.stamps, merged.updatedAt);
    if (!savedLocal.ok) return savedLocal;

    const payloadOf = (
      value: typeof merged,
    ): { version: 2; updatedAt: number; stamps: SettingsStamps; settings: SyncSettings } => ({
      version: 2,
      updatedAt: value.updatedAt || params.clock.now(),
      stamps: value.stamps,
      settings: pickSyncedSettings(value.settings),
    });

    if (!remoteFile || settingsFileChanged(payloadOf(merged), remoteFile)) {
      uploaded = true;
      const putResult = await params.transport.put(
        path,
        serializeJson(payloadOf(merged)),
        etag || undefined,
        params.signal,
      );
      if (putResult.ok) break;
      if (!isSyncConflictError(putResult.error) || round === SYNC_CONFLICT_ROUNDS) return putResult;
      await conflictBackoff(params.clock, params.backoffMs, round);
    } else {
      break;
    }
  }

  return ok(uploaded || merged.fromRemote.length > 0);
}

export type SyncServiceOptions = {
  transport: SyncTransport;
  adapter: SyncAdapter;
  clock?: Clock;
  logger?: Logger;
  onStatus?: (status: SyncStatus) => void;
  /** Base backoff between 412 retry rounds; 0 retries immediately (deterministic tests). */
  conflictBackoffMs?: number;
};

export type SyncService = {
  syncNow(): Promise<Result<SyncSummary>>;
  syncProgressOnly(): Promise<Result<number>>;
  testConnection(): Promise<Result<void>>;
  /** Aborts the in-flight sync, if any. Pending callers receive a cancelled result. */
  cancel(): void;
  /** Cancels the in-flight sync and marks the service disposed; further calls are no-ops. */
  dispose(): void;
};

export function createSyncService(options: SyncServiceOptions): SyncService {
  const clock = options.clock ?? systemClock;
  const logger = options.logger;
  const { transport, adapter } = options;
  const conflictBackoffMs = Math.max(0, options.conflictBackoffMs ?? 0);
  const queue = createSerialQueue('kissly-sync');
  let inFlight: Promise<Result<SyncSummary>> | null = null;
  let controller: AbortController | null = null;
  let disposed = false;

  const ensureFolder = async (): Promise<Result<void>> => {
    if (!transport.ensureFolder) return ok(undefined);
    return transport.ensureFolder();
  };

  const syncProgressOnlyInternal = async (signal?: AbortSignal): Promise<Result<number>> => {
    const folder = await ensureFolder();
    if (!folder.ok) return folder;
    return syncProgressFile({
      transport,
      clock,
      signal,
      backoffMs: conflictBackoffMs,
      readLocal: () => adapter.history.snapshot(),
      writeLocal: (items, tombstones) => adapter.history.replaceFromSync(items, tombstones),
    });
  };

  const settle = <T>(promise: Promise<Result<T>>): Promise<Result<T>> =>
    promise.then(
      (result) => result,
      (error: unknown) => err(toAppError(error, 'unknown')),
    );

  const run = async (): Promise<Result<SyncSummary>> => {
    if (disposed)
      return err(AppError.cancelled('Sync service disposed', { code: 'sync-disposed' }));
    controller = new AbortController();
    const signal = controller.signal;
    const failures: Partial<Record<SyncFailureCategory, string>> = {};
    const recordFailure = (category: SyncFailureCategory, result: Result<unknown>) => {
      if (!result.ok) failures[category] = result.error.message;
    };

    options.onStatus?.({ state: 'syncing', at: clock.now() });
    try {
      const folder = await ensureFolder();
      if (!folder.ok) {
        options.onStatus?.({ state: 'error', message: folder.error.message, at: clock.now() });
        return folder;
      }

      // Each channel settles independently: one collection failing must not skip
      // the other collections or the settings merge (A-08).
      const [subscriptions, favorites, sentences, vocabulary] = await Promise.all([
        settle(
          syncSubscriptionsFile({
            transport,
            clock,
            signal,
            backoffMs: conflictBackoffMs,
            readLocal: () => adapter.subscriptions.snapshot(),
            writeLocal: (items, tombstones, orderUpdatedAt) =>
              adapter.subscriptions.replaceFromSync(items, tombstones, orderUpdatedAt),
          }),
        ),
        settle(
          syncCollectionFile<FavoriteItem, FavoritesFile>({
            transport,
            path: SYNC_FILES.favorites,
            clock,
            signal,
            backoffMs: conflictBackoffMs,
            readLocal: () => adapter.favorites.snapshot(),
            writeLocal: (items, tombstones) => adapter.favorites.replaceFromSync(items, tombstones),
            merge: (local, remote, localDeleted, remoteDeleted) =>
              mergeFavorites(local, remote, localDeleted, remoteDeleted),
            payloadChanged: (merged, remote) => favoritesPayloadChanged(merged, remote),
            localChanged: (local, localDeleted, merged) =>
              favoritesLocalChanged(local, localDeleted, merged),
            payload: (merged, updatedAt) => favoritesPayload(merged, updatedAt),
          }),
        ),
        settle(
          syncCollectionFile<SentenceFavorite, SentencesFile>({
            transport,
            path: SYNC_FILES.sentences,
            clock,
            signal,
            backoffMs: conflictBackoffMs,
            readLocal: () => adapter.sentences.snapshot(),
            writeLocal: (items, tombstones) => adapter.sentences.replaceFromSync(items, tombstones),
            merge: (local, remote, localDeleted, remoteDeleted) =>
              mergeSentences(local, remote, localDeleted, remoteDeleted),
            payloadChanged: (merged, remote) => sentencesPayloadChanged(merged, remote),
            localChanged: (local, localDeleted, merged) =>
              sentencesLocalChanged(local, localDeleted, merged),
            payload: (merged, updatedAt) => sentencesPayload(merged, updatedAt),
          }),
        ),
        settle(
          syncVocabularyFile({
            transport,
            clock,
            signal,
            backoffMs: conflictBackoffMs,
            readLocal: () => adapter.vocabulary.snapshot(),
            writeLocal: (items, tombstones) =>
              adapter.vocabulary.replaceFromSync(items, tombstones),
            readLocalBooks: () => adapter.vocabularyBooks.snapshotBooks(),
            writeLocalBooks: (books) => adapter.vocabularyBooks.replaceBooksFromSync(books),
          }),
        ),
      ]);

      if (!subscriptions.ok) recordFailure('subscriptions', subscriptions);
      if (!favorites.ok) recordFailure('favorites', favorites);
      if (!sentences.ok) recordFailure('sentences', sentences);
      if (!vocabulary.ok) recordFailure('vocabulary', vocabulary);

      // Progress is best effort: it is written on a session boundary and a
      // failure must not fail the whole sync or block the settings merge.
      let progress = 0;
      const progressResult = await syncProgressOnlyInternal(signal);
      if (progressResult.ok) {
        progress = progressResult.value;
      } else {
        recordFailure('progress', progressResult);
        logger?.warn('progress sync failed', undefined, progressResult.error);
      }

      const settings = await settle(
        syncSettingsFile({
          transport,
          clock,
          signal,
          backoffMs: conflictBackoffMs,
          readLocal: () => adapter.settings.load(),
          writeLocal: (nextSettings, stamps, updatedAt) =>
            adapter.settings.save(nextSettings, stamps, updatedAt),
        }),
      );
      if (!settings.ok) recordFailure('settings', settings);

      const summary: SyncSummary = {
        subscriptions: subscriptions.ok ? subscriptions.value : 0,
        favorites: favorites.ok ? favorites.value : 0,
        sentences: sentences.ok ? sentences.value : 0,
        vocabulary: vocabulary.ok ? vocabulary.value : 0,
        progress,
        settingsUpdated: settings.ok && settings.value,
        updatedAt: clock.now(),
        failures: Object.keys(failures).length ? failures : undefined,
      };

      const firstFailure = !subscriptions.ok
        ? subscriptions.error
        : !favorites.ok
          ? favorites.error
          : !sentences.ok
            ? sentences.error
            : !vocabulary.ok
              ? vocabulary.error
              : !settings.ok
                ? settings.error
                : null;

      if (firstFailure) {
        // Keep the per-category breakdown reachable: only the first failure is
        // surfaced as the error, but the rest stay on `error.details.failures`
        // instead of being discarded, so callers can tell which channels failed.
        const errorWithFailures = new AppError(firstFailure.kind, firstFailure.message, {
          code: firstFailure.code,
          retryable: firstFailure.retryable,
          details: { failures: { ...failures } },
          cause: firstFailure.cause,
        });
        logger?.warn('sync completed with channel failures', { failures }, errorWithFailures);
        options.onStatus?.({ state: 'error', message: firstFailure.message, at: clock.now() });
        return err(errorWithFailures);
      }

      options.onStatus?.({
        state: 'ok',
        message: `Synced ${summary.subscriptions} subscriptions, ${summary.favorites} favorites, ${summary.sentences} sentences, ${summary.vocabulary} words, ${summary.progress} progress`,
        at: summary.updatedAt,
      });
      return ok(summary);
    } catch (error) {
      const appError = toAppError(error, 'unknown');
      logger?.error('sync failed', undefined, appError);
      options.onStatus?.({ state: 'error', message: appError.message, at: clock.now() });
      return err(appError);
    } finally {
      controller = null;
    }
  };

  const cancel = (): void => {
    controller?.abort();
  };

  return {
    syncNow() {
      if (disposed)
        return Promise.resolve(
          err(AppError.cancelled('Sync service disposed', { code: 'sync-disposed' })),
        );
      if (inFlight) return inFlight;
      const runPromise = queue(() => run()).finally(() => {
        if (inFlight === runPromise) inFlight = null;
      });
      inFlight = runPromise;
      return runPromise;
    },
    syncProgressOnly() {
      if (disposed)
        return Promise.resolve(
          err(AppError.cancelled('Sync service disposed', { code: 'sync-disposed' })),
        );
      return queue(() => syncProgressOnlyInternal(controller?.signal));
    },
    async testConnection() {
      if (!transport.test) return ok(undefined);
      return transport.test();
    },
    cancel,
    dispose() {
      disposed = true;
      cancel();
    },
  };
}
