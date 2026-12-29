import { createManualClock, type Clock } from '../../src/core/foundation/clock';
import { createMemoryKeyValueStore } from '../../src/core/foundation/kv';
import { ok } from '../../src/core/foundation/result';
import { createLearningRepositories, type LearningRepositories } from '../../src/core/learning';
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from '../../src/core/settings';
import type {
  CollectionTombstones,
  SettingsStamps,
  Subscription,
  SyncAdapter,
} from '../../src/core/sync/types';

export type MemorySyncAdapterOptions = {
  clock?: Clock;
  settings?: Partial<Settings>;
  stamps?: SettingsStamps;
  updatedAt?: number;
  subscriptions?: Subscription[];
  subscriptionTombstones?: CollectionTombstones;
  subscriptionOrderUpdatedAt?: number;
};

export type MemorySyncAdapter = {
  adapter: SyncAdapter;
  repos: LearningRepositories;
  getSettings(): Settings;
  getStamps(): SettingsStamps;
  getUpdatedAt(): number;
  getSubscriptions(): {
    items: Subscription[];
    tombstones: CollectionTombstones;
    orderUpdatedAt: number;
  };
};

/** In-memory sync adapter backed by the real learning repositories. */
export function createMemorySyncAdapter(options: MemorySyncAdapterOptions = {}): MemorySyncAdapter {
  const clock = options.clock ?? createManualClock(1000);
  const kv = createMemoryKeyValueStore();
  const repos = createLearningRepositories({ kv, clock });
  let settings = normalizeSettings({ ...DEFAULT_SETTINGS, ...(options.settings ?? {}) });
  let stamps: SettingsStamps = options.stamps ?? {};
  let updatedAt = options.updatedAt ?? 0;
  let subscriptions = {
    items: options.subscriptions ?? [],
    tombstones: options.subscriptionTombstones ?? {},
    orderUpdatedAt: options.subscriptionOrderUpdatedAt ?? 0,
  };

  const adapter: SyncAdapter = {
    subscriptions: {
      async snapshot() {
        return ok({
          items: [...subscriptions.items],
          tombstones: { ...subscriptions.tombstones },
          orderUpdatedAt: subscriptions.orderUpdatedAt,
        });
      },
      async replaceFromSync(items, tombstones, orderUpdatedAt) {
        subscriptions = { items: [...items], tombstones: { ...tombstones }, orderUpdatedAt };
        return ok(undefined);
      },
    },
    favorites: {
      snapshot: () => repos.favorites.snapshot(),
      replaceFromSync: (items, tombstones) => repos.favorites.replaceFromSync(items, tombstones),
    },
    sentences: {
      snapshot: () => repos.sentences.snapshot(),
      replaceFromSync: (items, tombstones) => repos.sentences.replaceFromSync(items, tombstones),
    },
    vocabulary: {
      snapshot: () => repos.vocabulary.snapshot(),
      replaceFromSync: (items, tombstones) => repos.vocabulary.replaceFromSync(items, tombstones),
    },
    vocabularyBooks: {
      snapshotBooks: () => repos.vocabulary.snapshotBooks(),
      replaceBooksFromSync: (books) => repos.vocabulary.replaceBooksFromSync(books),
    },
    history: {
      snapshot: () => repos.history.snapshot(),
      replaceFromSync: (items, tombstones) => repos.history.replaceFromSync(items, tombstones),
    },
    settings: {
      async load() {
        return ok({ settings, stamps, updatedAt });
      },
      async save(nextSettings, nextStamps, nextUpdatedAt) {
        settings = nextSettings;
        stamps = nextStamps;
        updatedAt = nextUpdatedAt;
        return ok(undefined);
      },
    },
  };

  return {
    adapter,
    repos,
    getSettings: () => settings,
    getStamps: () => stamps,
    getUpdatedAt: () => updatedAt,
    getSubscriptions: () => subscriptions,
  };
}
