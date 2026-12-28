import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { createManualClock } from '../../foundation/clock';
import {
  createWordEntry,
  type FavoriteItem,
  type HistoryItem,
  type SentenceFavorite,
  type WordEntry,
} from '../../learning';
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from '../../settings';
import { favoritesPayload, mergeFavorites } from '../favoritesMerge';
import { mergeProgress, progressFromHistory, progressPayload } from '../progressMerge';
import { mergeSentences, sentencesPayload } from '../sentencesMerge';
import { mergeSettings, pickSyncedSettings, stampsForAllKeys } from '../settingsMerge';
import { mergeSubscriptions } from '../subscriptionsMerge';
import { createSyncService } from '../service';
import { SYNC_FILES, type SettingsFile } from '../types';
import { mergeVocabulary, vocabularyPayload } from '../vocabularyMerge';
import { createMemorySyncAdapter } from '../../../../test/support/memorySyncAdapter';
import { createMemoryWebDavTransport } from '../../../../test/support/memoryWebdav';

const fixtureDir = resolve(__dirname, '../../../../test/fixtures/sync');

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(resolve(fixtureDir, name), 'utf8')) as T;
}

const localFavorites: FavoriteItem[] = [
  {
    videoId: 'vA',
    title: 'Local A',
    author: 'Author A',
    thumbnail: 'https://img/a.jpg',
    savedAt: 1000,
  },
  { videoId: 'vB', title: 'Local B', author: 'Author B', savedAt: 2000 },
];

const localSentences: SentenceFavorite[] = [
  {
    id: 's1',
    videoId: 'vid1',
    videoTitle: 'Video 1',
    videoAuthor: 'Channel 1',
    start: 1,
    end: 2,
    text: 'Local sentence 1',
    translation: '本地译文 1',
    savedAt: 100,
  },
  {
    id: 's2',
    videoId: 'vid2',
    videoTitle: 'Video 2',
    videoAuthor: 'Channel 2',
    start: 5,
    end: 6,
    text: 'Local sentence 2',
    savedAt: 200,
  },
];

const localVocabulary: WordEntry[] = [
  {
    id: 'w:apple',
    word: 'apple',
    meaning: '苹果（本地）',
    sentence: 'An apple.',
    videoId: 'vid1',
    createdAt: 100,
    mastery: 'learning',
    reviewCount: 2,
    dueAt: 500,
    updatedAt: 400,
  },
  {
    id: 'w:banana',
    word: 'banana',
    meaning: '香蕉',
    sentence: '',
    videoId: 'vid2',
    createdAt: 200,
    mastery: 'new',
    reviewCount: 0,
    dueAt: 200,
    updatedAt: 200,
  },
];

const localHistory: HistoryItem[] = [
  {
    videoId: 'v1',
    title: 'Local title 1',
    author: 'Local author',
    savedAt: 100,
    lastWatchedAt: 1000,
    progress: 0.9,
    resumeAt: 900,
    duration: 1000,
  },
  {
    videoId: 'v2',
    title: 'Local title 2',
    author: 'Author 2',
    savedAt: 200,
    lastWatchedAt: 2000,
    progress: 0.2,
    resumeAt: 0,
    duration: 1000,
  },
];

const localSubscriptions = [
  { channelId: 'C', title: 'Channel C', handle: '@C', addedAt: 300, order: 0 },
  { channelId: 'A', title: 'Channel A', handle: '@A', addedAt: 100, order: 1 },
];

describe('sync golden fixtures (legacy WebDAV file format)', () => {
  it('merges favorites into the legacy v2 file shape', () => {
    const remote = fixture<{ items: unknown[]; deleted: Record<string, number> }>(
      'legacy-favorites.json',
    );
    const merged = mergeFavorites(localFavorites, remote.items, { vC: 500 }, remote.deleted);
    expect(favoritesPayload(merged, 9999)).toEqual(fixture('expected-favorites-merge.json'));
  });

  it('merges sentence favorites into the legacy v2 file shape', () => {
    const remote = fixture<{ items: unknown[]; deleted: Record<string, number> }>(
      'legacy-sentences.json',
    );
    const merged = mergeSentences(localSentences, remote.items, {}, remote.deleted);
    expect(sentencesPayload(merged, 9999)).toEqual(fixture('expected-sentences-merge.json'));
  });

  it('merges vocabulary into the legacy v2 file shape', () => {
    const remote = fixture<{ items: unknown[]; deleted: Record<string, number> }>(
      'legacy-vocabulary.json',
    );
    const merged = mergeVocabulary(
      localVocabulary,
      remote.items,
      { 'w:cherry': 350 },
      remote.deleted,
    );
    expect(vocabularyPayload(merged, 9999)).toEqual(fixture('expected-vocabulary-merge.json'));
  });

  it('merges subscriptions into the legacy v2 file shape', () => {
    const remote = fixture<{
      items: typeof localSubscriptions;
      deleted: Record<string, number>;
      orderUpdatedAt: number;
    }>('legacy-subscriptions.json');
    const merged = mergeSubscriptions(
      localSubscriptions,
      remote.items,
      {},
      remote.deleted,
      5,
      remote.orderUpdatedAt,
    );
    expect({
      version: 2,
      updatedAt: 9999,
      orderUpdatedAt: merged.orderUpdatedAt,
      items: merged.items,
      deleted: merged.tombstones,
    }).toEqual(fixture('expected-subscriptions-merge.json'));
  });

  it('merges progress into the legacy v1 file shape', () => {
    const remote = fixture<{ items: unknown[]; deleted: Record<string, number> }>(
      'legacy-progress.json',
    );
    const merged = mergeProgress(
      progressFromHistory(localHistory, 9999),
      remote.items,
      { v3: 1500 },
      remote.deleted,
    );
    expect(progressPayload(merged, 9999)).toEqual(fixture('expected-progress-merge.json'));
  });

  it('merges settings v2 and v1 files field by field', () => {
    const localSettings: Settings = normalizeSettings({
      ...DEFAULT_SETTINGS,
      sourceLang: 'fr',
      targetLang: 'zh-CN',
      learningLang: 'en',
    });
    const localStamps = { sourceLang: 200, targetLang: 100, learningLang: 100 };

    const v2 = fixture<SettingsFile>('legacy-settings-v2.json');
    const mergedV2 = mergeSettings(
      localSettings,
      localStamps,
      200,
      v2.settings,
      v2.stamps,
      Number(v2.updatedAt) || 0,
    );
    expect({
      version: 2,
      updatedAt: mergedV2.updatedAt,
      stamps: mergedV2.stamps,
      settings: pickSyncedSettings(mergedV2.settings),
    }).toEqual(fixture('expected-settings-v2-merge.json'));
    expect(mergedV2.fromRemote).toEqual(['targetLang']);

    const v1 = fixture<SettingsFile>('legacy-settings-v1.json');
    const mergedV1 = mergeSettings(
      localSettings,
      localStamps,
      200,
      v1.settings,
      v1.stamps,
      Number(v1.updatedAt) || 0,
    );
    expect({
      version: 2,
      updatedAt: mergedV1.updatedAt,
      stamps: mergedV1.stamps,
      settings: pickSyncedSettings(mergedV1.settings),
    }).toEqual(fixture('expected-settings-v1-merge.json'));
  });
});

describe('sync interop with a legacy WebDAV account (fake transport)', () => {
  function seedLegacyAccount() {
    return createMemoryWebDavTransport({
      [SYNC_FILES.favorites]: fixture('legacy-favorites.json'),
      [SYNC_FILES.sentences]: fixture('legacy-sentences.json'),
      [SYNC_FILES.vocabulary]: fixture('legacy-vocabulary.json'),
      [SYNC_FILES.subscriptions]: fixture('legacy-subscriptions.json'),
      [SYNC_FILES.progress]: fixture('legacy-progress.json'),
      [SYNC_FILES.settings]: fixture('legacy-settings-v2.json'),
    });
  }

  function seedLocalDevice(clock: ReturnType<typeof createManualClock>) {
    const device = createMemorySyncAdapter({
      clock,
      settings: { sourceLang: 'fr', targetLang: 'zh-CN', learningLang: 'en' },
      stamps: { sourceLang: 200, targetLang: 100, learningLang: 100 },
      updatedAt: 200,
      subscriptions: localSubscriptions,
      subscriptionOrderUpdatedAt: 5,
    });
    return device;
  }

  it('syncs a new device against legacy files and keeps the legacy format', async () => {
    const clock = createManualClock(9999);
    const transport = seedLegacyAccount();
    const device = seedLocalDevice(clock);
    await device.repos.favorites.replaceFromSync(localFavorites, { vC: 500 });
    await device.repos.sentences.replaceFromSync(localSentences, {});
    await device.repos.vocabulary.replaceFromSync(localVocabulary, { 'w:cherry': 350 });
    await device.repos.history.replaceFromSync(localHistory, { v3: 1500 });

    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      subscriptions: 3,
      favorites: 3,
      sentences: 3,
      vocabulary: 3,
      progress: 3,
      settingsUpdated: true,
      updatedAt: 9999,
    });

    expect(transport.readJson(SYNC_FILES.favorites)).toEqual(
      fixture('expected-favorites-merge.json'),
    );
    expect(transport.readJson(SYNC_FILES.sentences)).toEqual(
      fixture('expected-sentences-merge.json'),
    );
    expect(transport.readJson(SYNC_FILES.vocabulary)).toEqual(
      fixture('expected-vocabulary-merge.json'),
    );
    expect(transport.readJson(SYNC_FILES.subscriptions)).toEqual(
      fixture('expected-subscriptions-merge.json'),
    );
    expect(transport.readJson(SYNC_FILES.progress)).toEqual(
      fixture('expected-progress-merge.json'),
    );
    expect(transport.readJson(SYNC_FILES.settings)).toEqual(
      fixture('expected-settings-v2-merge.json'),
    );

    // The settings file never carries credentials or non-synced fields.
    const settingsText = JSON.stringify(transport.readJson(SYNC_FILES.settings));
    expect(settingsText).not.toContain('password');
    expect(settingsText).not.toContain('remote-secret');
    expect(settingsText).not.toContain('theme');

    // Local device adopted remote items.
    const favorites = await device.repos.favorites.list();
    expect(favorites.ok && favorites.value.map((item) => item.videoId)).toEqual(['vD', 'vB', 'vA']);
    const sentences = await device.repos.sentences.list();
    expect(sentences.ok && sentences.value.map((item) => item.id)).toEqual(['s3', 's2', 's1']);
    const vocabulary = await device.repos.vocabulary.list();
    expect(vocabulary.ok && vocabulary.value.map((item) => item.word)).toEqual([
      'apple',
      'date',
      'banana',
    ]);
    const history = await device.repos.history.list();
    expect(history.ok && history.value.map((item) => item.videoId)).toEqual(['v4', 'v2', 'v1']);
    expect(device.getSettings().targetLang).toBe('ja');
    expect(device.getSettings().sourceLang).toBe('fr');
    expect(device.getSubscriptions().items.map((item) => item.channelId)).toEqual(['C', 'A', 'B']);
  });

  it('adopts changes written by an old app version and uploads local additions', async () => {
    const clock = createManualClock(9999);
    const transport = seedLegacyAccount();
    const device = seedLocalDevice(clock);
    await device.repos.favorites.replaceFromSync(localFavorites, { vC: 500 });
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    expect((await service.syncNow()).ok).toBe(true);

    // Legacy app on another device writes legacy-format files directly.
    const legacyFavorites = transport.readJson<{
      version: 2;
      updatedAt: number;
      items: Array<Record<string, unknown>>;
      deleted: Record<string, number>;
    }>(SYNC_FILES.favorites);
    expect(legacyFavorites?.version).toBe(2);
    transport.writeRaw(SYNC_FILES.favorites, {
      version: 2,
      updatedAt: 5000,
      items: [
        ...(legacyFavorites?.items ?? []),
        { videoId: 'vF', title: 'Legacy F', author: 'Legacy Author', savedAt: 4000 },
      ],
      deleted: { ...(legacyFavorites?.deleted ?? {}), vD: 3500 },
    });
    const legacyVocabulary = transport.readJson<{
      version: 2;
      updatedAt: number;
      items: Array<Record<string, unknown>>;
      deleted: Record<string, number>;
    }>(SYNC_FILES.vocabulary);
    transport.writeRaw(SYNC_FILES.vocabulary, {
      version: 2,
      updatedAt: 5000,
      items: [
        ...(legacyVocabulary?.items ?? []),
        {
          id: 'w:fig',
          word: 'fig',
          meaning: '无花果',
          sentence: 'A fig.',
          videoId: 'vid9',
          createdAt: 4500,
          mastery: 'new',
          reviewCount: 0,
          dueAt: 4500,
          updatedAt: 4500,
        },
      ],
      deleted: legacyVocabulary?.deleted ?? {},
    });

    // New app adds a favorite locally, then syncs.
    await device.repos.favorites.toggle({
      videoId: 'vG',
      title: 'New G',
      author: 'New Author',
      savedAt: 6000,
    });
    const second = await service.syncNow();
    expect(second.ok).toBe(true);

    const favorites = await device.repos.favorites.list();
    expect(favorites.ok && favorites.value.map((item) => item.videoId)).toEqual([
      'vG',
      'vF',
      'vB',
      'vA',
    ]);
    const vocabulary = await device.repos.vocabulary.list();
    expect(vocabulary.ok && vocabulary.value.some((item) => item.word === 'fig')).toBe(true);

    const remoteFavorites = transport.readJson<{
      version: number;
      items: Array<{ videoId: string }>;
      deleted: Record<string, number>;
    }>(SYNC_FILES.favorites);
    expect(remoteFavorites?.version).toBe(2);
    expect(remoteFavorites?.items.map((item) => item.videoId)).toEqual(['vG', 'vF', 'vB', 'vA']);
    expect(remoteFavorites?.deleted).toMatchObject({ vC: 500, vD: 3500 });
  });

  it('re-merges on a 412 conflict instead of overwriting the other device', async () => {
    const clock = createManualClock(9999);
    const transport = createMemoryWebDavTransport({
      [SYNC_FILES.favorites]: {
        version: 2,
        updatedAt: 10,
        items: [{ videoId: 'remote1', title: 'Remote 1', author: 'A', savedAt: 10 }],
        deleted: {},
      },
    });
    const device = createMemorySyncAdapter({ clock });
    await device.repos.favorites.replaceFromSync(
      [{ videoId: 'local1', title: 'Local 1', author: 'B', savedAt: 20 }],
      {},
    );

    let injected = false;
    transport.beforePut = (path, self) => {
      if (injected || path !== SYNC_FILES.favorites) return;
      injected = true;
      // Another device writes between our GET and PUT.
      self.writeRaw(path, {
        version: 2,
        updatedAt: 30,
        items: [
          { videoId: 'remote1', title: 'Remote 1', author: 'A', savedAt: 10 },
          { videoId: 'remote2', title: 'Remote 2', author: 'C', savedAt: 30 },
        ],
        deleted: {},
      });
    };

    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    const remote = transport.readJson<{ items: Array<{ videoId: string }> }>(SYNC_FILES.favorites);
    expect(remote?.items.map((item) => item.videoId)).toEqual(['remote2', 'local1', 'remote1']);
    const local = await device.repos.favorites.list();
    expect(local.ok && local.value.map((item) => item.videoId)).toEqual([
      'remote2',
      'local1',
      'remote1',
    ]);
    expect(transport.putCalls.filter((call) => call.path === SYNC_FILES.favorites)).toHaveLength(2);
  });

  it('keeps progress best-effort and still merges settings', async () => {
    const clock = createManualClock(9999);
    const transport = createMemoryWebDavTransport({
      [SYNC_FILES.progress]: 'not json at all',
    });
    const device = createMemorySyncAdapter({
      clock,
      settings: { sourceLang: 'fr', targetLang: 'zh-CN', learningLang: 'en' },
      stamps: stampsForAllKeys(100),
      updatedAt: 100,
    });
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.progress).toBe(0);
    // Settings still synced even though progress.json was corrupt.
    expect(transport.readJson<SettingsFile>(SYNC_FILES.settings)?.settings?.sourceLang).toBe('fr');
  });

  it('creates a vocabulary entry through the repository and syncs it', async () => {
    const clock = createManualClock(5000);
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    await device.repos.vocabulary.add(
      createWordEntry({ word: 'hello', meaning: '你好', videoId: 'v1', now: 5000 }),
    );
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    const remote = transport.readJson<{ items: Array<{ word: string }> }>(SYNC_FILES.vocabulary);
    expect(remote?.items.map((item) => item.word)).toEqual(['hello']);
  });
});
