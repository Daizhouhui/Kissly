import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { useSyncExternalStore } from 'react';
import {
  createAsyncKeyValueStore,
  createHttpClient,
  createLogBuffer,
  createLogger,
  createSecretsService,
  createStorageWriteFailureTracker,
  err,
  ok,
  systemClock,
  toAppError,
  type KeyValueStore,
  type Logger,
  type Result,
} from '@/src/core/foundation';
import { createSecureStoreAdapter } from '@/src/core/foundation/secure-store-adapter';
import {
  createLearningRepositories,
  createSpeechController,
  type SpeechSynthesizer,
} from '@/src/core/learning';
import {
  CACHE_CATEGORIES,
  createFeedRepository,
  createSubscriptionRepository,
  createTitleTranslationService,
  type TitleTranslator,
} from '@/src/core/library';
import { createKvSettingsRepository, type Settings, type SettingsKey } from '@/src/core/settings';
import { createTranslationService } from '@/src/core/translate/translation';
import { createChannelSource, createVideoSource, InnertubeClient } from '@/src/core/youtube';
import {
  isSystemTranslationAvailable,
  prepareSystemTranslation,
  systemTranslate,
} from '@/modules/kissly-system-translate';
import {
  createSyncFacade,
  createWebDavTransport,
  createWebdavProfileRepository,
  resolveWebdavConfig,
  validateWebdavConfig,
  type SettingsStamps,
  type SyncAdapter,
  type SyncStatus,
  type SyncTransport,
  type WebDavTransport,
} from '@/src/app/facades/syncFacade';
import { createSettingsStore } from './settingsStore';

export const logBuffer = createLogBuffer(500);
export const logger: Logger = createLogger({ scope: 'app', buffer: logBuffer });
export const writeFailureTracker = createStorageWriteFailureTracker(
  () => systemClock.now(),
  logger,
);

export const kv: KeyValueStore = createAsyncKeyValueStore({
  backend: AsyncStorage,
  logger,
  onWriteFailure: (key, error) => writeFailureTracker.record(key, error),
});
export const secrets = createSecretsService(createSecureStoreAdapter(), logger);
export const http = createHttpClient({
  logger: logger.child('http'),
  defaultRetries: 1,
  defaultRetryDelayMs: 400,
});

export const settingsStore = createSettingsStore(
  createKvSettingsRepository(kv, 'settings', logger.child('settings')),
);

export function useSettings<T>(selector: (settings: Settings) => T): T {
  return useSyncExternalStore(settingsStore.subscribe, () =>
    selector(settingsStore.getSnapshot().settings),
  );
}

export function useSetting<K extends SettingsKey>(key: K): Settings[K] {
  return useSyncExternalStore(
    settingsStore.subscribe,
    () => settingsStore.getSnapshot().settings[key],
  );
}

export function useSettingsHydrated(): boolean {
  return useSyncExternalStore(settingsStore.subscribe, () => settingsStore.getSnapshot().hydrated);
}

export const learning = createLearningRepositories({ kv, logger: logger.child('learning') });

export const youtubeClient = new InnertubeClient({ http, clock: systemClock });
export const channelSource = createChannelSource({
  client: youtubeClient,
  kv,
  clock: systemClock,
});
export const videoSource = createVideoSource({ client: youtubeClient });

export const subscriptions = createSubscriptionRepository({ kv, logger: logger.child('subs') });
export const feed = createFeedRepository({
  kv,
  channelSource,
  logger: logger.child('feed'),
});

export const translation = createTranslationService({
  http,
  kv,
  secrets,
  getSettings: () => settingsStore.getSnapshot().settings,
  logger: logger.child('translate'),
  systemBridge: {
    isAvailable: isSystemTranslationAvailable,
    prepare: async (source, target) => {
      await prepareSystemTranslation(source, target);
    },
    translate: systemTranslate,
  },
});

const titleTranslator: TitleTranslator = {
  async translate(texts, options) {
    const result = await translation.translateTexts(texts, {
      from: options.sourceLang,
      to: options.targetLang,
    });
    return result.ok ? ok(result.value.texts) : err(result.error);
  },
};

export const titleTranslation = createTitleTranslationService({
  kv,
  translator: titleTranslator,
  logger: logger.child('titles'),
});

export const webdavProfiles = createWebdavProfileRepository({ kv, logger: logger.child('webdav') });

const SYNC_STATUS_KEY = 'appShell.syncStatus.v1';

export type SyncStatusSnapshot = SyncStatus & { lastSyncAt: number };

let syncStatus: SyncStatusSnapshot = { state: 'idle', lastSyncAt: 0 };
const syncStatusListeners = new Set<() => void>();

function emitSyncStatus(next: SyncStatusSnapshot) {
  syncStatus = next;
  for (const listener of syncStatusListeners) listener();
}

export function getSyncStatus(): SyncStatusSnapshot {
  return syncStatus;
}

export function subscribeSyncStatus(listener: () => void): () => void {
  syncStatusListeners.add(listener);
  return () => syncStatusListeners.delete(listener);
}

export function useSyncStatus(): SyncStatusSnapshot {
  return useSyncExternalStore(subscribeSyncStatus, getSyncStatus);
}

export async function hydrateSyncStatus(): Promise<void> {
  const saved = await kv.get<{ lastSyncAt?: number }>(SYNC_STATUS_KEY);
  if (saved && typeof saved.lastSyncAt === 'number' && saved.lastSyncAt > syncStatus.lastSyncAt) {
    emitSyncStatus({ ...syncStatus, lastSyncAt: saved.lastSyncAt });
  }
}

function handleSyncStatus(status: SyncStatus): void {
  const lastSyncAt = status.state === 'ok' && status.at ? status.at : syncStatus.lastSyncAt;
  emitSyncStatus({ ...status, lastSyncAt });
  if (status.state === 'ok' && status.at) {
    // Persisting the last-sync badge is best effort; the write failure is
    // already tracked by the kv store's onWriteFailure hook.
    void kv.set(SYNC_STATUS_KEY, { lastSyncAt: status.at }).catch(() => undefined);
  }
}

function createDynamicTransport(): SyncTransport & {
  ensureFolder(): Promise<Result<void>>;
  test(): Promise<Result<void>>;
} {
  let cachedKey = '';
  let cached: WebDavTransport | null = null;
  const resolve = async (): Promise<Result<WebDavTransport>> => {
    const settings = settingsStore.getSnapshot().settings;
    const config = await resolveWebdavConfig(settings, secrets);
    const invalid = validateWebdavConfig(config);
    if (invalid) return err(invalid);
    const key = [config.url, config.username, config.password, config.folder].join('|');
    if (!cached || cachedKey !== key) {
      cached = createWebDavTransport({
        url: config.url,
        username: config.username,
        password: config.password,
        folder: config.folder,
        http,
        logger: logger.child('webdav'),
      });
      cachedKey = key;
    }
    return ok(cached);
  };
  return {
    async get(path) {
      const transport = await resolve();
      return transport.ok ? transport.value.get(path) : err(transport.error);
    },
    async put(path, data, ifMatchEtag) {
      const transport = await resolve();
      return transport.ok ? transport.value.put(path, data, ifMatchEtag) : err(transport.error);
    },
    async ensureFolder() {
      const transport = await resolve();
      return transport.ok ? transport.value.ensureFolder() : err(transport.error);
    },
    async test() {
      const transport = await resolve();
      return transport.ok ? transport.value.test() : err(transport.error);
    },
  };
}

const syncAdapter: SyncAdapter = {
  subscriptions: {
    snapshot: () => subscriptions.snapshot(),
    replaceFromSync: (items, tombstones, orderUpdatedAt) =>
      subscriptions.replaceFromSync(items, tombstones, orderUpdatedAt),
  },
  favorites: {
    snapshot: () => learning.favorites.snapshot(),
    replaceFromSync: (items, tombstones) => learning.favorites.replaceFromSync(items, tombstones),
  },
  sentences: {
    snapshot: () => learning.sentences.snapshot(),
    replaceFromSync: (items, tombstones) => learning.sentences.replaceFromSync(items, tombstones),
  },
  vocabulary: {
    snapshot: () => learning.vocabulary.snapshot(),
    replaceFromSync: (items, tombstones) => learning.vocabulary.replaceFromSync(items, tombstones),
  },
  vocabularyBooks: {
    snapshotBooks: () => learning.vocabulary.snapshotBooks(),
    replaceBooksFromSync: (books) => learning.vocabulary.replaceBooksFromSync(books),
  },
  history: {
    snapshot: () => learning.history.snapshot(),
    replaceFromSync: (items, tombstones) => learning.history.replaceFromSync(items, tombstones),
  },
  settings: {
    async load() {
      const current = settingsStore.getSnapshot().settings;
      const stamps = (await kv.get<SettingsStamps>('appShell.settingsSyncStamps.v1')) ?? {};
      const updatedAt = (await kv.get<number>('appShell.settingsSyncUpdatedAt.v1')) ?? 0;
      return ok({ settings: current, stamps, updatedAt });
    },
    async save(nextSettings, stamps, updatedAt) {
      const saved = await settingsStore.replace(nextSettings);
      if (!saved.ok) return saved;
      try {
        await kv.set('appShell.settingsSyncStamps.v1', stamps);
        await kv.set('appShell.settingsSyncUpdatedAt.v1', updatedAt);
      } catch (error) {
        const appError = toAppError(error, 'storage');
        logger.warn('settings sync metadata save failed', undefined, appError);
        return err(appError);
      }
      return ok(undefined);
    },
  },
};

export const sync = createSyncFacade({
  transport: createDynamicTransport(),
  adapter: syncAdapter,
  logger: logger.child('sync'),
  isEnabled: () => settingsStore.getSnapshot().settings.webdav.enabled,
  onStatus: handleSyncStatus,
});

const expoSynthesizer: SpeechSynthesizer = {
  async speak(text, options) {
    Speech.speak(text, {
      language: options.language,
      rate: options.rate,
      pitch: options.pitch,
    });
  },
  async stop() {
    await Speech.stop();
  },
};

export const speech = createSpeechController(expoSynthesizer, logger.child('speech'));

export type CacheCategoryStats = {
  id: string;
  labelKey: string;
  keys: number;
  bytes: number;
  cachedCueLines: number;
  estimatedSavedCalls: number;
};

const CACHE_LABEL_KEYS: Record<string, string> = {
  captions: 'settings.cacheCategoryCaptions',
  'ai-seg': 'settings.cacheCategoryAiSeg',
  feed: 'settings.cacheCategoryFeed',
  'title-cache': 'settings.cacheCategoryTitleCache',
  'video-meta': 'settings.cacheCategoryVideoMeta',
  words: 'settings.cacheCategoryWords',
};

function estimateBytes(value: unknown): number {
  try {
    return JSON.stringify(value).length * 2;
  } catch {
    return 0;
  }
}

function cueUsage(value: unknown): { lines: number; calls: number } | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as { value?: { cues?: unknown } };
  const cues = record.value?.cues;
  if (!Array.isArray(cues)) return null;
  const lines = cues.filter(
    (cue) =>
      cue &&
      typeof cue === 'object' &&
      typeof (cue as { translation?: unknown }).translation === 'string' &&
      ((cue as { translation: string }).translation ?? '').trim().length > 0,
  ).length;
  return { lines, calls: 1 };
}

export async function getCacheStats(): Promise<{
  totalBytes: number;
  cachedCueLines: number;
  estimatedSavedCalls: number;
  categories: CacheCategoryStats[];
}> {
  const categories: CacheCategoryStats[] = CACHE_CATEGORIES.map((category) => ({
    id: category.id,
    labelKey: CACHE_LABEL_KEYS[category.id] ?? category.label,
    keys: 0,
    bytes: 0,
    cachedCueLines: 0,
    estimatedSavedCalls: 0,
  }));
  for (const category of CACHE_CATEGORIES) {
    const target = categories.find((item) => item.id === category.id);
    if (!target) continue;
    for (const prefix of category.prefixes) {
      const keys = await kv.keys(prefix);
      for (const key of keys) {
        const value = await kv.get<unknown>(key);
        target.keys += 1;
        target.bytes += estimateBytes(value);
        if (key.startsWith('cues:')) {
          const usage = cueUsage(value);
          if (usage) {
            target.cachedCueLines += usage.lines;
            target.estimatedSavedCalls += usage.calls;
          }
        }
      }
    }
  }
  return {
    totalBytes: categories.reduce((sum, item) => sum + item.bytes, 0),
    cachedCueLines: categories.reduce((sum, item) => sum + item.cachedCueLines, 0),
    estimatedSavedCalls: categories.reduce((sum, item) => sum + item.estimatedSavedCalls, 0),
    categories,
  };
}

async function deleteByPrefixes(prefixes: readonly string[]): Promise<number> {
  let removed = 0;
  for (const prefix of prefixes) {
    const keys = await kv.keys(prefix);
    for (const key of keys) {
      await kv.delete(key);
      removed += 1;
    }
  }
  return removed;
}

export async function clearCacheCategory(id: string): Promise<number> {
  const category = CACHE_CATEGORIES.find((item) => item.id === id);
  if (!category) return 0;
  const removed = await deleteByPrefixes(category.prefixes);
  if (id === 'title-cache') titleTranslation.resetMemory();
  if (id === 'captions') translation.resetTranslationCacheMemory();
  return removed;
}

export async function clearAllCache(): Promise<number> {
  const removed = await deleteByPrefixes(CACHE_CATEGORIES.flatMap((item) => item.prefixes));
  titleTranslation.resetMemory();
  translation.resetTranslationCacheMemory();
  await feed.clearCache();
  return removed;
}
