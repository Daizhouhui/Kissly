import { createMemoryKeyValueStore, type KeyValueStore } from '@/src/core/foundation';
import { createLearningRepositories } from '@/src/core/learning';
import { createSubscriptionRepository } from '@/src/core/library';
import { resolveSettings } from '@/src/core/settings';
import {
  LEGACY_IMPORT_FLAG_KEY,
  SYNC_STAMPS_KEY,
  SYNC_STATUS_KEY,
  SYNC_UPDATED_KEY,
  migrateLegacyState,
  parseLegacyState,
  type LegacyYoutubeStatus,
} from './legacyMigration';

const NOW = 1_800_000_000_000;

function legacyState(overrides: Record<string, unknown> = {}) {
  return {
    settings: {
      interfaceLang: 'zh-CN',
      targetLang: 'zh-CN',
      learningLang: 'en',
      theme: 'dark',
      designVersion: 1,
      dailyWordGoal: 15,
      subtitle: { fontSize: 22 },
    },
    subscriptions: [
      {
        channelId: 'UC_alpha',
        title: 'Alpha Channel',
        handle: '@alpha',
        addedAt: NOW - 3000,
        order: 0,
      },
    ],
    subscriptionTombstones: { UC_gone: NOW - 1000 },
    favorites: [
      {
        videoId: 'vid_1',
        title: 'Saved Video',
        author: 'Alpha Channel',
        thumbnail: 'https://example.com/1.jpg',
        savedAt: NOW - 2000,
      },
    ],
    sentenceFavorites: [
      {
        id: 'sent_1',
        videoId: 'vid_1',
        videoTitle: 'Saved Video',
        videoAuthor: 'Alpha Channel',
        text: 'Hello world',
        translation: 'Hello world translated',
        start: 12,
        savedAt: NOW - 1500,
      },
    ],
    vocabulary: [
      {
        id: 'word_1',
        word: 'serendipity',
        phoneticUs: '/ˌserənˈdɪpəti/',
        meaning: 'unexpected good fortune',
        addedAt: NOW - 2500,
        reviewCount: 2,
        nextReviewAt: NOW + 86_400_000,
      },
    ],
    history: [
      {
        videoId: 'vid_1',
        title: 'Saved Video',
        author: 'Alpha Channel',
        thumbnail: 'https://example.com/1.jpg',
        progress: 0.4,
        resumeAt: 42,
        lastWatchedAt: NOW - 500,
      },
    ],
    favoriteTombstones: {},
    sentenceTombstones: {},
    vocabularyTombstones: {},
    historyTombstones: {},
    lastSyncAt: NOW - 10_000,
    settingsStamps: { theme: NOW - 100 },
    settingsUpdatedAt: NOW - 100,
    youtubeLoginStatus: 'loggedIn',
    youtubeLoginCheckedAt: NOW - 50,
    youtubeAvatar: 'https://example.com/avatar.jpg',
    ...overrides,
  };
}

function setup() {
  const kv = createMemoryKeyValueStore();
  const learning = createLearningRepositories({ kv });
  const subscriptions = createSubscriptionRepository({ kv });
  const youtube: LegacyYoutubeStatus[] = [];
  const warnings: string[] = [];
  const deps = (
    raw: string | null,
    overrides: Partial<Parameters<typeof migrateLegacyState>[0]> = {},
  ) => ({
    readLegacyRaw: async () => raw,
    kv,
    resolveSettings: (value: unknown) => resolveSettings(value),
    importLearning: (value: unknown) => learning.importLegacy(value),
    importSubscriptions: (value: unknown) => subscriptions.importLegacy(value),
    setYoutubeStatus: (status: LegacyYoutubeStatus) => youtube.push(status),
    warn: (message: string) => warnings.push(message),
    ...overrides,
  });
  return { kv, learning, subscriptions, youtube, warnings, deps };
}

describe('legacyMigration', () => {
  it('parses zustand persist wrapper and plain state objects', () => {
    expect(parseLegacyState(JSON.stringify({ state: { theme: 'dark' }, version: 0 }))).toEqual({
      theme: 'dark',
    });
    expect(parseLegacyState(JSON.stringify({ theme: 'light' }))).toEqual({ theme: 'light' });
    expect(parseLegacyState('not json')).toBeNull();
    expect(parseLegacyState('[]')).toBeNull();
    expect(parseLegacyState(null)).toBeNull();
  });

  it('migrates settings, learning, subscriptions and sync metadata into new keys', async () => {
    const { kv, learning, subscriptions, youtube, deps } = setup();
    const raw = JSON.stringify({ state: legacyState(), version: 0 });

    const result = await migrateLegacyState(deps(raw));

    expect(result).toEqual({ migrated: true, learning: true, subscriptions: true });
    expect(await kv.get<unknown>(LEGACY_IMPORT_FLAG_KEY)).toBe(true);

    const settings = await kv.get<Record<string, unknown>>('settings');
    expect(settings?.theme).toBe('dark');
    expect(settings?.dailyWordGoal).toBe(15);
    expect(settings?.designVersion).toBe(2);
    expect((settings?.subtitle as Record<string, unknown>)?.fontSize).toBe(22);

    const vocab = await learning.vocabulary.list();
    expect(vocab.ok && vocab.value.map((item) => item.word)).toEqual(['serendipity']);
    const sentences = await learning.sentences.list();
    expect(sentences.ok && sentences.value.map((item) => item.id)).toEqual(['sent_1']);
    const favorites = await learning.favorites.list();
    expect(favorites.ok && favorites.value.map((item) => item.videoId)).toEqual(['vid_1']);
    const history = await learning.history.list();
    expect(history.ok && history.value.map((item) => item.videoId)).toEqual(['vid_1']);
    const subs = await subscriptions.list();
    expect(subs.ok && subs.value.map((item) => item.channelId)).toEqual(['UC_alpha']);

    expect(await kv.get<unknown>(SYNC_STAMPS_KEY)).toEqual({ theme: NOW - 100 });
    expect(await kv.get<unknown>(SYNC_UPDATED_KEY)).toBe(NOW - 100);
    expect(await kv.get<unknown>(SYNC_STATUS_KEY)).toEqual({ lastSyncAt: NOW - 10_000 });
    expect(youtube).toEqual([
      { status: 'loggedIn', checkedAt: NOW - 50, avatar: 'https://example.com/avatar.jpg' },
    ]);
  });

  it('is idempotent on subsequent launches', async () => {
    const { kv, learning, subscriptions, deps } = setup();
    const raw = JSON.stringify({ state: legacyState(), version: 0 });

    const first = await migrateLegacyState(deps(raw));
    expect(first.migrated).toBe(true);
    const second = await migrateLegacyState(deps(raw));
    expect(second).toEqual({ migrated: false, reason: 'already-migrated' });

    const vocab = await learning.vocabulary.list();
    expect(vocab.ok && vocab.value).toHaveLength(1);
    const subs = await subscriptions.list();
    expect(subs.ok && subs.value).toHaveLength(1);
    expect(await kv.get<unknown>(LEGACY_IMPORT_FLAG_KEY)).toBe(true);
  });

  it('does nothing when no legacy data exists', async () => {
    const { kv, deps } = setup();
    const result = await migrateLegacyState(deps(null));
    expect(result).toEqual({ migrated: false, reason: 'no-legacy' });
    expect(await kv.get<unknown>(LEGACY_IMPORT_FLAG_KEY)).toBeUndefined();
  });

  it('tolerates corrupt legacy payloads without writing the flag', async () => {
    const { kv, deps } = setup();
    const broken = await migrateLegacyState(deps('{not-json'));
    expect(broken).toEqual({ migrated: false, reason: 'bad-legacy' });
    expect(await kv.get<unknown>(LEGACY_IMPORT_FLAG_KEY)).toBeUndefined();

    const arrayPayload = await migrateLegacyState(deps('[1,2,3]'));
    expect(arrayPayload).toEqual({ migrated: false, reason: 'bad-legacy' });
    expect(await kv.get<unknown>(LEGACY_IMPORT_FLAG_KEY)).toBeUndefined();
  });

  it('tolerates empty and malformed slices inside a valid legacy payload', async () => {
    const { kv, deps } = setup();
    const raw = JSON.stringify({
      state: {
        settings: { theme: 'light' },
        subscriptions: 'oops',
        vocabulary: [{ bad: true }, null],
        history: [],
        favorites: null,
        sentenceFavorites: 42,
        youtubeLoginStatus: 'unknown',
      },
      version: 0,
    });
    const result = await migrateLegacyState(deps(raw));
    expect(result.migrated).toBe(true);
    expect(await kv.get<unknown>(LEGACY_IMPORT_FLAG_KEY)).toBe(true);
  });

  it('keeps existing new settings and retries when an import fails', async () => {
    const { kv, deps } = setup();
    await kv.set('settings', { theme: 'light', designVersion: 2 });
    const raw = JSON.stringify({ state: legacyState(), version: 0 });
    let fail = true;
    const failingDeps = deps(raw, {
      importLearning: async () => {
        if (fail) throw new Error('disk busy');
        return { ok: true };
      },
    });

    const first = await migrateLegacyState(failingDeps);
    expect(first.migrated).toBe(false);
    expect(first.reason).toBe('import-failed');
    expect(await kv.get<unknown>(LEGACY_IMPORT_FLAG_KEY)).toBeUndefined();
    expect((await kv.get<Record<string, unknown>>('settings'))?.theme).toBe('light');

    fail = false;
    const second = await migrateLegacyState(failingDeps);
    expect(second.migrated).toBe(true);
    expect(await kv.get<unknown>(LEGACY_IMPORT_FLAG_KEY)).toBe(true);
  });

  it('reads legacy data through a KeyValueStore-backed reader', async () => {
    const kv: KeyValueStore = createMemoryKeyValueStore();
    const raw = JSON.stringify({ state: legacyState(), version: 0 });
    const result = await migrateLegacyState({
      readLegacyRaw: async () => raw,
      kv,
      resolveSettings: (value) => resolveSettings(value),
      importLearning: async () => ({ ok: true }),
      importSubscriptions: async () => ({ ok: true }),
      setYoutubeStatus: () => undefined,
    });
    expect(result.migrated).toBe(true);
  });
});
