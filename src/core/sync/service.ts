import { systemClock, type Clock } from '../foundation/clock';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, toAppError, type Result } from '../foundation/result';
import type { FavoriteItem, HistoryItem, SentenceFavorite, WordEntry } from '../learning';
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
  vocabularyLocalChanged,
  vocabularyPayload,
  vocabularyPayloadChanged,
} from './vocabularyMerge';

const HISTORY_SYNC_LIMIT = 120;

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
  const remoteRead = await params.transport.get(params.path);
  if (!remoteRead.ok) return remoteRead;
  const remoteParsed = parseJsonBytes<TFile>(remoteRead.value);
  if (!remoteParsed.ok) return remoteParsed;
  const remoteFile = remoteParsed.value;
  const etag = remoteRead.value?.etag ?? '';

  let finalMerged = params.merge(
    local.value.items,
    remoteFile?.items,
    local.value.tombstones,
    remoteFile?.deleted ?? {},
  );

  if (!remoteFile || params.payloadChanged(finalMerged, remoteFile)) {
    const putResult = await params.transport.put(
      params.path,
      serializeJson(params.payload(finalMerged, params.clock.now())),
      etag || undefined,
    );
    if (!putResult.ok) {
      if (!isSyncConflictError(putResult.error)) return putResult;
      // Another device wrote between our GET and PUT: re-read both sides and
      // merge again instead of overwriting its newer items with our snapshot.
      const retryRead = await params.transport.get(params.path);
      if (!retryRead.ok) return retryRead;
      const retryParsed = parseJsonBytes<TFile>(retryRead.value);
      if (!retryParsed.ok) return retryParsed;
      const latest = await params.readLocal();
      if (!latest.ok) return latest;
      finalMerged = params.merge(
        latest.value.items,
        retryParsed.value?.items,
        latest.value.tombstones,
        retryParsed.value?.deleted ?? {},
      );
      const retryPut = await params.transport.put(
        params.path,
        serializeJson(params.payload(finalMerged, params.clock.now())),
        retryRead.value?.etag || undefined,
      );
      if (!retryPut.ok) return retryPut;
    }
  }

  // The server copy is the baseline; the latest local state may contain edits
  // made after the initial snapshot. Merge once more before replacing local so
  // a concurrent add/delete is never dropped.
  const latest = await params.readLocal();
  if (!latest.ok) return latest;
  const applied = params.merge(
    latest.value.items,
    finalMerged.items,
    latest.value.tombstones,
    finalMerged.tombstones,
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
  const remoteRead = await params.transport.get(path);
  if (!remoteRead.ok) return remoteRead;
  const remoteParsed = parseJsonBytes<SubscriptionsFile>(remoteRead.value);
  if (!remoteParsed.ok) return remoteParsed;
  const remoteFile = remoteParsed.value;
  const remoteItems = Array.isArray(remoteFile?.items) ? remoteFile.items : [];
  const remoteDeleted = remoteFile?.deleted ?? {};

  let finalMerged = mergeSubscriptions(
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

  if (!remoteFile || subscriptionPayloadChanged(finalMerged, remoteFile)) {
    const putResult = await params.transport.put(
      path,
      serializeJson(payloadOf(finalMerged)),
      remoteRead.value?.etag || undefined,
    );
    if (!putResult.ok) {
      if (!isSyncConflictError(putResult.error)) return putResult;
      const retryRead = await params.transport.get(path);
      if (!retryRead.ok) return retryRead;
      const retryParsed = parseJsonBytes<SubscriptionsFile>(retryRead.value);
      if (!retryParsed.ok) return retryParsed;
      const latest = await params.readLocal();
      if (!latest.ok) return latest;
      const retryFile = retryParsed.value;
      finalMerged = mergeSubscriptions(
        latest.value.items,
        Array.isArray(retryFile?.items) ? retryFile.items : [],
        latest.value.tombstones,
        retryFile?.deleted ?? {},
        latest.value.orderUpdatedAt,
        retryFile?.orderUpdatedAt ?? retryFile?.updatedAt ?? 0,
      );
      const retryPut = await params.transport.put(
        path,
        serializeJson(payloadOf(finalMerged)),
        retryRead.value?.etag || undefined,
      );
      if (!retryPut.ok) return retryPut;
    }
  }

  const latest = await params.readLocal();
  if (!latest.ok) return latest;
  const applied = mergeSubscriptions(
    latest.value.items,
    finalMerged.items,
    latest.value.tombstones,
    finalMerged.tombstones,
    latest.value.orderUpdatedAt,
    finalMerged.orderUpdatedAt,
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
  readLocal: () => Promise<Result<CollectionSnapshot<HistoryItem>>>;
  writeLocal: (items: HistoryItem[], tombstones: CollectionTombstones) => Promise<Result<unknown>>;
}): Promise<Result<number>> {
  const path = SYNC_FILES.progress;
  const local = await params.readLocal();
  if (!local.ok) return local;
  const now = params.clock.now();
  const remoteRead = await params.transport.get(path);
  if (!remoteRead.ok) return remoteRead;
  const remoteParsed = parseJsonBytes<ProgressFile>(remoteRead.value);
  if (!remoteParsed.ok) return remoteParsed;
  const remoteFile = remoteParsed.value;

  let finalMerged = mergeProgress(
    progressFromHistory(local.value.items, now),
    remoteFile?.items,
    local.value.tombstones,
    remoteFile?.deleted ?? {},
  );

  if (!remoteFile || progressPayloadChanged(finalMerged, remoteFile)) {
    const putResult = await params.transport.put(
      path,
      serializeJson(progressPayload(finalMerged, now)),
      remoteRead.value?.etag || undefined,
    );
    if (!putResult.ok) {
      if (!isSyncConflictError(putResult.error)) return putResult;
      const retryRead = await params.transport.get(path);
      if (!retryRead.ok) return retryRead;
      const retryParsed = parseJsonBytes<ProgressFile>(retryRead.value);
      if (!retryParsed.ok) return retryParsed;
      const latest = await params.readLocal();
      if (!latest.ok) return latest;
      finalMerged = mergeProgress(
        progressFromHistory(latest.value.items, params.clock.now()),
        retryParsed.value?.items,
        latest.value.tombstones,
        retryParsed.value?.deleted ?? {},
      );
      const retryPut = await params.transport.put(
        path,
        serializeJson(progressPayload(finalMerged, params.clock.now())),
        retryRead.value?.etag || undefined,
      );
      if (!retryPut.ok) return retryPut;
    }
  }

  const latest = await params.readLocal();
  if (!latest.ok) return latest;
  const applied = mergeProgress(
    progressFromHistory(latest.value.items, params.clock.now()),
    finalMerged.items,
    latest.value.tombstones,
    finalMerged.tombstones,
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

async function syncSettingsFile(params: {
  transport: SyncTransport;
  clock: Clock;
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
  const remoteRead = await params.transport.get(path);
  if (!remoteRead.ok) return remoteRead;
  const remoteParsed = parseJsonBytes<SettingsFile>(remoteRead.value);
  if (!remoteParsed.ok) return remoteParsed;
  const remoteFile = remoteParsed.value;

  const merged = mergeSettings(
    local.value.settings,
    local.value.stamps,
    local.value.updatedAt,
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
  let uploaded = false;

  if (!remoteFile || settingsFileChanged(payloadOf(merged), remoteFile)) {
    uploaded = true;
    const putResult = await params.transport.put(
      path,
      serializeJson(payloadOf(merged)),
      remoteRead.value?.etag || undefined,
    );
    if (!putResult.ok) {
      if (!isSyncConflictError(putResult.error)) return putResult;
      // Another device wrote between our GET and PUT. Re-merge both sides
      // instead of overwriting its newer keys with our stale snapshot.
      const retryRead = await params.transport.get(path);
      if (!retryRead.ok) return retryRead;
      const retryParsed = parseJsonBytes<SettingsFile>(retryRead.value);
      if (!retryParsed.ok) return retryParsed;
      const latest = await params.readLocal();
      if (!latest.ok) return latest;
      const retryMerged = mergeSettings(
        latest.value.settings,
        latest.value.stamps,
        latest.value.updatedAt,
        retryParsed.value?.settings,
        retryParsed.value?.stamps,
        Number(retryParsed.value?.updatedAt) || 0,
      );
      const retrySaved = await params.writeLocal(
        retryMerged.settings,
        retryMerged.stamps,
        retryMerged.updatedAt,
      );
      if (!retrySaved.ok) return retrySaved;
      const retryPut = await params.transport.put(
        path,
        serializeJson(payloadOf(retryMerged)),
        retryRead.value?.etag || undefined,
      );
      if (!retryPut.ok) return retryPut;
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
};

export type SyncService = {
  syncNow(): Promise<Result<SyncSummary>>;
  syncProgressOnly(): Promise<Result<number>>;
  testConnection(): Promise<Result<void>>;
};

export function createSyncService(options: SyncServiceOptions): SyncService {
  const clock = options.clock ?? systemClock;
  const logger = options.logger;
  const { transport, adapter } = options;
  let inFlight: Promise<Result<SyncSummary>> | null = null;

  const ensureFolder = async (): Promise<Result<void>> => {
    if (!transport.ensureFolder) return ok(undefined);
    return transport.ensureFolder();
  };

  const syncProgressOnly = async (): Promise<Result<number>> => {
    const folder = await ensureFolder();
    if (!folder.ok) return folder;
    return syncProgressFile({
      transport,
      clock,
      readLocal: () => adapter.history.snapshot(),
      writeLocal: (items, tombstones) => adapter.history.replaceFromSync(items, tombstones),
    });
  };

  const fail = (error: AppError): Result<SyncSummary> => {
    logger?.warn('sync failed', { code: error.code }, error);
    options.onStatus?.({ state: 'error', message: error.message, at: clock.now() });
    return err(error);
  };

  const run = async (): Promise<Result<SyncSummary>> => {
    options.onStatus?.({ state: 'syncing', at: clock.now() });
    try {
      const folder = await ensureFolder();
      if (!folder.ok) {
        options.onStatus?.({ state: 'error', message: folder.error.message, at: clock.now() });
        return folder;
      }

      const [subscriptions, favorites, sentences, vocabulary] = await Promise.all([
        syncSubscriptionsFile({
          transport,
          clock,
          readLocal: () => adapter.subscriptions.snapshot(),
          writeLocal: (items, tombstones, orderUpdatedAt) =>
            adapter.subscriptions.replaceFromSync(items, tombstones, orderUpdatedAt),
        }),
        syncCollectionFile<FavoriteItem, FavoritesFile>({
          transport,
          path: SYNC_FILES.favorites,
          clock,
          readLocal: () => adapter.favorites.snapshot(),
          writeLocal: (items, tombstones) => adapter.favorites.replaceFromSync(items, tombstones),
          merge: (local, remote, localDeleted, remoteDeleted) =>
            mergeFavorites(local, remote, localDeleted, remoteDeleted),
          payloadChanged: (merged, remote) => favoritesPayloadChanged(merged, remote),
          localChanged: (local, localDeleted, merged) =>
            favoritesLocalChanged(local, localDeleted, merged),
          payload: (merged, updatedAt) => favoritesPayload(merged, updatedAt),
        }),
        syncCollectionFile<SentenceFavorite, SentencesFile>({
          transport,
          path: SYNC_FILES.sentences,
          clock,
          readLocal: () => adapter.sentences.snapshot(),
          writeLocal: (items, tombstones) => adapter.sentences.replaceFromSync(items, tombstones),
          merge: (local, remote, localDeleted, remoteDeleted) =>
            mergeSentences(local, remote, localDeleted, remoteDeleted),
          payloadChanged: (merged, remote) => sentencesPayloadChanged(merged, remote),
          localChanged: (local, localDeleted, merged) =>
            sentencesLocalChanged(local, localDeleted, merged),
          payload: (merged, updatedAt) => sentencesPayload(merged, updatedAt),
        }),
        syncCollectionFile<WordEntry, VocabularyFile>({
          transport,
          path: SYNC_FILES.vocabulary,
          clock,
          readLocal: () => adapter.vocabulary.snapshot(),
          writeLocal: (items, tombstones) => adapter.vocabulary.replaceFromSync(items, tombstones),
          merge: (local, remote, localDeleted, remoteDeleted) =>
            mergeVocabulary(local, remote, localDeleted, remoteDeleted),
          payloadChanged: (merged, remote) => vocabularyPayloadChanged(merged, remote),
          localChanged: (local, localDeleted, merged) =>
            vocabularyLocalChanged(local, localDeleted, merged),
          payload: (merged, updatedAt) => vocabularyPayload(merged, updatedAt),
        }),
      ]);
      if (!subscriptions.ok) return fail(subscriptions.error);
      if (!favorites.ok) return fail(favorites.error);
      if (!sentences.ok) return fail(sentences.error);
      if (!vocabulary.ok) return fail(vocabulary.error);

      // Progress is best effort: it is written on a session boundary and a
      // failure must not fail the whole sync or block the settings merge.
      let progress = 0;
      const progressResult = await syncProgressOnly();
      if (progressResult.ok) {
        progress = progressResult.value;
      } else {
        logger?.warn('progress sync failed (best effort)', undefined, progressResult.error);
      }

      const settings = await syncSettingsFile({
        transport,
        clock,
        readLocal: () => adapter.settings.load(),
        writeLocal: (nextSettings, stamps, updatedAt) =>
          adapter.settings.save(nextSettings, stamps, updatedAt),
      });
      if (!settings.ok) return fail(settings.error);

      const summary: SyncSummary = {
        subscriptions: subscriptions.value,
        favorites: favorites.value,
        sentences: sentences.value,
        vocabulary: vocabulary.value,
        progress,
        settingsUpdated: settings.value,
        updatedAt: clock.now(),
      };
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
    }
  };

  return {
    syncNow() {
      if (inFlight) return inFlight;
      const runPromise = run().finally(() => {
        if (inFlight === runPromise) inFlight = null;
      });
      inFlight = runPromise;
      return runPromise;
    },
    syncProgressOnly,
    async testConnection() {
      if (!transport.test) return ok(undefined);
      return transport.test();
    },
  };
}
