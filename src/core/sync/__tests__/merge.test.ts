import { DEFAULT_SETTINGS, type Settings } from '../../settings';
import {
  favoritesLocalChanged,
  favoritesPayload,
  favoritesPayloadChanged,
  mergeFavorites,
} from '../favoritesMerge';
import {
  applyProgressToHistory,
  mergeProgress,
  progressFromHistory,
  progressLocalChanged,
  progressPayloadChanged,
} from '../progressMerge';
import { mergeSentences, sentencesPayloadChanged, sentencesPayload } from '../sentencesMerge';
import {
  normalizeSettingsMeta,
  readSettingsSyncMeta,
  writeSettingsSyncMeta,
  changedSettingKeys,
  mergeSettings,
  pickSyncedSettings,
  settingsFileChanged,
  stampsForAllKeys,
  SYNCED_SETTING_KEYS,
} from '../settingsMerge';
import { createMemoryKeyValueStore } from '../../foundation';
import { parseSettingsImport } from '../settingsImport';
import {
  localSubscriptionChanged,
  mergeSubscriptions,
  subscriptionPayloadChanged,
} from '../subscriptionsMerge';
import {
  mergeVocabulary,
  mergeVocabularyBooks,
  vocabularyBooksLocalChanged,
  vocabularyBooksPayloadChanged,
  vocabularyPayload,
  vocabularyPayloadChanged,
} from '../vocabularyMerge';
import {
  WEBDAV_PROVIDERS,
  findMatchingWebdavProfile,
  findWebdavProvider,
  newWebdavProfileId,
  normalizeWebdavProfiles,
  providerCopy,
  upsertWebdavProfile,
  webdavProfileNameFor,
  webdavServerUrlError,
} from '../profiles';
import { validateWebdavConfig } from '../config';
import { setRuntimeLang, t } from '../../i18n';
import type {
  FavoriteItem,
  HistoryItem,
  SentenceFavorite,
  WordBook,
  WordEntry,
} from '../../learning';

function fav(videoId: string, savedAt: number, extra: Partial<FavoriteItem> = {}): FavoriteItem {
  return {
    videoId,
    title: `Video ${videoId}`,
    author: `Author ${videoId}`,
    thumbnail: `https://img/${videoId}.jpg`,
    savedAt,
    ...extra,
  };
}

function sentence(
  id: string,
  savedAt: number,
  extra: Partial<SentenceFavorite> = {},
): SentenceFavorite {
  return {
    id,
    videoId: `video-${id}`,
    videoTitle: `Video ${id}`,
    videoAuthor: 'Channel',
    start: 1,
    end: 2,
    text: `Spoken ${id}`,
    translation: `译文 ${id}`,
    savedAt,
    ...extra,
  };
}

function sub(channelId: string, extra: Record<string, unknown> = {}) {
  return {
    channelId,
    title: `Channel ${channelId}`,
    handle: `@${channelId}`,
    addedAt: 100,
    ...extra,
  };
}

describe('sync/favorites merge', () => {
  it('keeps favorites from both devices and lets local fields win', () => {
    const merged = mergeFavorites([fav('A', 10)], [fav('B', 20)], {}, {});
    expect(merged.items.map((item) => item.videoId)).toEqual(['B', 'A']);
    expect(merged.items[0].title).toBe('Video B');

    const localWins = mergeFavorites(
      [fav('A', 10, { thumbnail: 'local.jpg' })],
      [fav('A', 10, { thumbnail: undefined })],
      {},
      {},
    );
    expect(localWins.items[0].thumbnail).toBe('local.jpg');
    expect(localWins.items[0].author).toBe('Author A');
  });

  it('propagates deletes and lets a newer re-add win', () => {
    expect(mergeFavorites([], [fav('A', 10)], {}, { A: 50 }).items).toHaveLength(0);
    const readded = mergeFavorites([fav('A', 60)], [fav('A', 10)], {}, { A: 50 });
    expect(readded.items).toHaveLength(1);
    expect(readded.tombstones).toEqual({});
    expect(mergeFavorites([], [], { A: 20 }, { A: 50, B: 30 }).tombstones).toEqual({
      A: 50,
      B: 30,
    });
  });

  it('detects payload and local differences', () => {
    const merged = mergeFavorites([], [fav('A', 10), fav('B', 20)], {}, {});
    const remote = {
      version: 2 as const,
      updatedAt: 1,
      items: merged.items,
      deleted: merged.tombstones,
    };
    expect(favoritesPayloadChanged(merged, remote)).toBe(false);
    expect(favoritesLocalChanged([], {}, merged)).toBe(true);

    const localMerged = mergeFavorites([fav('A', 10)], [], {}, {});
    expect(
      favoritesPayloadChanged(localMerged, {
        version: 2,
        updatedAt: 1,
        items: [fav('A', 11)],
        deleted: {},
      }),
    ).toBe(true);
    expect(
      favoritesPayloadChanged(localMerged, {
        version: 2,
        updatedAt: 1,
        items: localMerged.items,
        deleted: { A: 5 },
      }),
    ).toBe(true);
    expect(
      favoritesPayloadChanged(localMerged, {
        version: 1 as unknown as 2,
        updatedAt: 1,
        items: localMerged.items,
        deleted: {},
      }),
    ).toBe(true);
    expect(favoritesLocalChanged([fav('A', 10)], {}, localMerged)).toBe(false);
    expect(favoritesLocalChanged([fav('A', 10)], { B: 3 }, localMerged)).toBe(true);
    expect(favoritesPayload(localMerged, 99)).toEqual({
      version: 2,
      updatedAt: 99,
      items: localMerged.items,
      deleted: {},
    });
  });

  it('drops broken remote rows instead of crashing', () => {
    const merged = mergeFavorites(
      [],
      [{ videoId: '' }, { videoId: 'B', savedAt: 'nope' }, null],
      {},
      {},
    );
    expect(merged.items).toHaveLength(1);
    expect(merged.items[0].videoId).toBe('B');
    expect(merged.items[0].savedAt).toBe(0);
  });
});

describe('sync/sentences merge', () => {
  it('collapses duplicates, keeps the newest 500 and respects tombstones', () => {
    const dup = mergeSentences([], [sentence('s1', 10), sentence('s1', 11)], {}, {});
    expect(dup.items).toHaveLength(1);
    expect(dup.items[0].id).toBe('s1');

    const local = Array.from({ length: 600 }, (_, index) => sentence(`s${index}`, index));
    const merged = mergeSentences(local, [], {}, {});
    expect(merged.items).toHaveLength(500);
    expect(merged.items[0].id).toBe('s599');
    expect(merged.items[499].id).toBe('s100');

    const deleted = mergeSentences([sentence('s1', 10)], [sentence('s1', 10)], { s1: 20 }, {});
    expect(deleted.items).toHaveLength(0);
    expect(deleted.tombstones).toEqual({ s1: 20 });

    const unchanged = mergeSentences([sentence('s1', 10)], [], {}, {});
    expect(
      sentencesPayloadChanged(unchanged, {
        version: 2,
        updatedAt: 1,
        items: unchanged.items,
        deleted: unchanged.tombstones,
      }),
    ).toBe(false);
    expect(sentencesPayload(unchanged, 5).version).toBe(2);
  });
});

describe('sync/vocabulary merge', () => {
  it('merges entries by updatedAt and keeps tombstones', () => {
    const local: WordEntry[] = [
      {
        id: 'w:apple',
        word: 'apple',
        meaning: '苹果',
        sentence: 'An apple.',
        videoId: 'v1',
        createdAt: 10,
        mastery: 'learning',
        reviewCount: 1,
        dueAt: 100,
        updatedAt: 50,
      },
    ];
    const remote = [
      { word: 'apple', meaning: 'old', createdAt: 10, updatedAt: 20 },
      { word: 'banana', meaning: '香蕉', createdAt: 30, updatedAt: 30 },
      { word: 'cherry', meaning: '樱桃', createdAt: 40, updatedAt: 40 },
    ];
    const merged = mergeVocabulary(local, remote, {}, { 'w:cherry': 45 });
    expect(merged.items.map((item) => item.word)).toEqual(['apple', 'banana']);
    expect(merged.items[0].meaning).toBe('苹果');
    expect(merged.tombstones).toEqual({ 'w:cherry': 45 });
    expect(
      vocabularyPayloadChanged(merged, {
        version: 2,
        updatedAt: 1,
        items: merged.items,
        deleted: merged.tombstones,
      }),
    ).toBe(false);
  });

  it('keeps reviewing/familiar from remote and normalizes unknown mastery to new', () => {
    const remote = [
      { word: 'alpha', mastery: 'reviewing', updatedAt: 10 },
      { word: 'bravo', mastery: 'familiar', updatedAt: 10 },
      { word: 'charlie', mastery: 'mystery', updatedAt: 10 },
    ];
    const merged = mergeVocabulary([], remote);
    const byWord = Object.fromEntries(merged.items.map((item) => [item.word, item.mastery]));
    expect(byWord.alpha).toBe('reviewing');
    expect(byWord.bravo).toBe('familiar');
    expect(byWord.charlie).toBe('new');
  });
});

describe('sync/vocabulary books merge', () => {
  const book = (id: string, name: string, updatedAt: number): WordBook => ({
    id,
    name,
    createdAt: 10,
    updatedAt,
    sortOrder: 0,
  });

  it('unions books by id and applies LWW on updatedAt', () => {
    const local = [book('b1', 'Local One', 20), book('b2', 'Local Two', 20)];
    const remote = [
      { id: 'b1', name: 'Remote Newer', createdAt: 10, updatedAt: 40 },
      { id: 'b3', name: 'Remote Three', createdAt: 10, updatedAt: 10 },
    ];
    const merged = mergeVocabularyBooks(local, remote);
    expect(new Set(merged.map((item) => item.id))).toEqual(new Set(['b1', 'b2', 'b3']));
    expect(merged.find((item) => item.id === 'b1')?.name).toBe('Remote Newer');
  });

  it('reports payload changes by id set, shape and archived flag', () => {
    const merged = [book('b1', 'One', 20), book('b2', 'Two', 20)];
    expect(
      vocabularyBooksPayloadChanged(merged, {
        version: 2,
        updatedAt: 1,
        items: [],
        deleted: {},
        books: merged,
      }),
    ).toBe(false);
    expect(
      vocabularyBooksPayloadChanged(merged, {
        version: 2,
        updatedAt: 1,
        items: [],
        deleted: {},
      }),
    ).toBe(true);
    const renamed = [book('b1', 'Renamed', 20), book('b2', 'Two', 20)];
    expect(
      vocabularyBooksPayloadChanged(renamed, {
        version: 2,
        updatedAt: 1,
        items: [],
        deleted: {},
        books: merged,
      }),
    ).toBe(true);
    const archived = merged.map((item) => ({ ...item, archived: true }));
    expect(
      vocabularyBooksPayloadChanged(archived, {
        version: 2,
        updatedAt: 1,
        items: [],
        deleted: {},
        books: merged,
      }),
    ).toBe(true);
  });

  it('compares local vs merged books for write-back', () => {
    const local = [book('b1', 'One', 20)];
    const same = [book('b1', 'One', 20)];
    const newer = [book('b1', 'One', 30)];
    expect(vocabularyBooksLocalChanged(local, same)).toBe(false);
    expect(vocabularyBooksLocalChanged(local, newer)).toBe(true);
  });

  it('omits the books key when empty, includes it otherwise', () => {
    const empty = vocabularyPayload({ items: [], tombstones: {} }, 100, []);
    expect('books' in empty).toBe(false);
    const withBooks = vocabularyPayload({ items: [], tombstones: {} }, 100, [
      book('b1', 'One', 20),
    ]);
    expect(withBooks.books).toHaveLength(1);
  });
});

describe('sync/subscriptions merge', () => {
  it('keeps a channel added mid-sync and a channel removed mid-sync', () => {
    const remoteFile = { items: [sub('R1')], deleted: {}, orderUpdatedAt: 10 };
    const merged = mergeSubscriptions([sub('A')], remoteFile.items, {}, {}, 5, 10);
    const latestLocal = [sub('C', { addedAt: 200 }), sub('A')];
    const retryRemote = { items: [sub('R1'), sub('B')], deleted: {}, orderUpdatedAt: 20 };
    const retryMerged = mergeSubscriptions(latestLocal, retryRemote.items, {}, {}, 6, 20);
    expect(merged.items.some((item) => item.channelId === 'A')).toBe(true);
    expect(retryMerged.items.some((item) => item.channelId === 'C')).toBe(true);
    expect(retryMerged.items.some((item) => item.channelId === 'B')).toBe(true);

    const finalMerged = mergeSubscriptions(
      [sub('A'), sub('C', { addedAt: 200 })],
      [sub('R1')],
      {},
      {},
      5,
      10,
    );
    const applied = mergeSubscriptions(
      [sub('C', { addedAt: 200 })],
      finalMerged.items,
      { A: 300 },
      finalMerged.tombstones,
      6,
      finalMerged.orderUpdatedAt,
    );
    expect(applied.items.some((item) => item.channelId === 'A')).toBe(false);
    expect(applied.items.some((item) => item.channelId === 'C')).toBe(true);
  });

  it('orders additions deterministically and keeps remote order on first sync', () => {
    const local = [sub('C', { addedAt: 300, order: 0 }), sub('A', { addedAt: 100, order: 1 })];
    const remote = [sub('A', { addedAt: 100, order: 0 }), sub('B', { addedAt: 50, order: 1 })];
    expect(mergeSubscriptions(local, remote, {}, {}, 5, 10).items.map((i) => i.channelId)).toEqual([
      'C',
      'A',
      'B',
    ]);
    const both = [sub('A', { addedAt: 100, order: 0 }), sub('B', { addedAt: 200, order: 1 })];
    expect(mergeSubscriptions(local, both, {}, {}, 5, 10).items.map((i) => i.channelId)).toEqual([
      'C',
      'B',
      'A',
    ]);
    const firstSyncRemote = [
      sub('B', { addedAt: 50, order: 0 }),
      sub('A', { addedAt: 100, order: 1 }),
    ];
    expect(
      mergeSubscriptions([], firstSyncRemote, {}, {}, 0, 10).items.map((i) => i.channelId),
    ).toEqual(['B', 'A']);
  });

  it('keeps channel statistics and detects payload/local changes', () => {
    const localStats = mergeSubscriptions(
      [sub('A', { subscriberCount: '1.2M', videoCount: '340' })],
      [sub('A')],
      {},
      {},
      5,
      10,
    );
    expect(localStats.items[0].subscriberCount).toBe('1.2M');
    expect(localStats.items[0].videoCount).toBe('340');
    const remoteStats = mergeSubscriptions(
      [sub('A')],
      [sub('A', { subscriberCount: '800K', videoCount: '120' })],
      {},
      {},
      5,
      10,
    );
    expect(remoteStats.items[0].subscriberCount).toBe('800K');

    const remote = {
      version: 2 as const,
      updatedAt: 1,
      orderUpdatedAt: localStats.orderUpdatedAt,
      items: localStats.items.map((item) => ({ ...item, subscriberCount: '1.3M' })),
      deleted: localStats.tombstones,
    };
    expect(subscriptionPayloadChanged(localStats, remote)).toBe(true);
    const same = mergeSubscriptions(localStats.items, [], {}, {}, 10, 10);
    expect(localSubscriptionChanged(same.items, same.tombstones, same.orderUpdatedAt, same)).toBe(
      false,
    );
    const unchangedRemote = {
      version: 2 as const,
      updatedAt: 1,
      orderUpdatedAt: localStats.orderUpdatedAt,
      items: localStats.items,
      deleted: localStats.tombstones,
    };
    expect(subscriptionPayloadChanged(localStats, unchangedRemote)).toBe(false);
  });
});

describe('sync/progress merge', () => {
  const DAY = 24 * 60 * 60 * 1000;

  function entry(
    videoId: string,
    lastWatchedAt: number,
    extra: Partial<HistoryItem> = {},
  ): HistoryItem {
    return {
      videoId,
      title: `Video ${videoId}`,
      author: 'Channel',
      savedAt: lastWatchedAt,
      lastWatchedAt,
      progress: 0.5,
      resumeAt: 10,
      duration: 100,
      ...extra,
    };
  }

  function progress(videoId: string, lastWatchedAt: number, extra: Record<string, unknown> = {}) {
    return {
      videoId,
      title: `Remote ${videoId}`,
      author: 'Remote Channel',
      progress: 0.5,
      resumeAt: 10,
      duration: 100,
      lastWatchedAt,
      ...extra,
    };
  }

  it('merges resume points with monotonic progress and newest resumeAt', () => {
    const merged = mergeProgress(
      [progress('v1', 100, { resumeAt: 90, progress: 0.9, title: 'Local' })],
      [progress('v1', 200, { resumeAt: 5, progress: 0.9, title: 'Remote' })],
      {},
      {},
    );
    expect(merged.items[0].progress).toBe(0.9);
    expect(merged.items[0].resumeAt).toBe(5);
    expect(merged.items[0].title).toBe('Remote');

    const localNewer = mergeProgress(
      [progress('v1', 300, { resumeAt: 70 })],
      [progress('v1', 200, { resumeAt: 10 })],
      {},
      {},
    );
    expect(localNewer.items[0].lastWatchedAt).toBe(300);
    expect(localNewer.items[0].resumeAt).toBe(70);

    expect(mergeProgress([], [progress('v1', 10)], {}, { v1: 50 }).items).toHaveLength(0);
    const readded = mergeProgress([progress('v1', 60)], [], {}, { v1: 50 });
    expect(readded.items).toHaveLength(1);
    expect(readded.tombstones).toEqual({});
  });

  it('applies remote resume points to history without overwriting local titles', () => {
    const history = [entry('v1', 100, { title: 'Local title', resumeAt: 30, progress: 0.3 })];
    const merged = mergeProgress(
      [],
      [
        progress('v1', 200, {
          title: 'Remote title',
          author: 'Remote author',
          resumeAt: 60,
          progress: 0.8,
        }),
      ],
    );
    const next = applyProgressToHistory(history, merged);
    expect(next).toHaveLength(1);
    expect(next[0].title).toBe('Local title');
    expect(next[0].resumeAt).toBe(60);
    expect(next[0].progress).toBe(0.8);

    const recreated = applyProgressToHistory(
      [],
      mergeProgress([], [progress('v2', 200, { title: 'Remote' })]),
    );
    expect(recreated).toHaveLength(1);
    expect(recreated[0].videoId).toBe('v2');
    expect(recreated[0].savedAt).toBe(200);

    const noTitle = applyProgressToHistory(
      [],
      mergeProgress([], [{ videoId: 'v3', progress: 0.4, lastWatchedAt: 200 }]),
    );
    expect(noTitle).toHaveLength(0);

    const dropped = applyProgressToHistory(
      [entry('v1', 100), entry('v2', 200)],
      mergeProgress([], [], {}, { v1: 150 }),
    );
    expect(dropped.map((item) => item.videoId)).toEqual(['v2']);

    const many = Array.from({ length: 130 }, (_, index) => entry(`v${index}`, index));
    const capped = applyProgressToHistory(many, mergeProgress([], [], {}, {}));
    expect(capped).toHaveLength(120);
    expect(capped[0].videoId).toBe('v129');
  });

  it('uploads only the newest 60 recent entries', () => {
    const now = 10_000 * DAY;
    const history = Array.from({ length: 80 }, (_, index) =>
      entry(`v${index}`, now - index * 60 * 60 * 1000),
    );
    const items = progressFromHistory(history, now);
    expect(items).toHaveLength(60);
    expect(items[0].videoId).toBe('v0');

    const staleNow = 100 * DAY;
    const fresh = progressFromHistory(
      [entry('fresh', staleNow - 5 * DAY), entry('stale', staleNow - 40 * DAY)],
      staleNow,
    );
    expect(fresh.map((item) => item.videoId)).toEqual(['fresh']);
  });

  it('detects payload/local differences and keeps resumeAt=0 valid', () => {
    const merged = mergeProgress([], [progress('v1', 100)], {}, {});
    expect(
      progressPayloadChanged(merged, {
        version: 1,
        updatedAt: 1,
        items: merged.items,
        deleted: merged.tombstones,
      }),
    ).toBe(false);
    expect(
      progressPayloadChanged(merged, {
        version: 1,
        updatedAt: 1,
        items: [progress('v1', 100, { resumeAt: 11 })],
        deleted: {},
      }),
    ).toBe(true);
    expect(
      progressPayloadChanged(merged, {
        version: 1,
        updatedAt: 1,
        items: merged.items,
        deleted: { v1: 9 },
      }),
    ).toBe(true);

    const now = Date.now();
    const mergedNow = mergeProgress([], [progress('v1', now)], {}, {});
    const history = [entry('v1', now, { progress: 0.5, resumeAt: 10 })];
    expect(progressLocalChanged(history, {}, mergedNow)).toBe(false);
    expect(progressLocalChanged([], {}, mergedNow)).toBe(true);

    const localHistory = [entry('v1', now, { resumeAt: 0, progress: 0.4 })];
    const uploaded = progressFromHistory(localHistory, now);
    expect(uploaded[0].resumeAt).toBe(0);
    const mergedZero = mergeProgress(
      localHistory,
      [progress('v1', now - 1000, { resumeAt: 600, progress: 0.5 })],
      {},
      {},
    );
    expect(mergedZero.items[0].resumeAt).toBe(0);
    expect(applyProgressToHistory(localHistory, mergedZero, now)[0].resumeAt).toBe(0);

    const remoteZero = mergeProgress(
      [entry('v1', now - 1000, { resumeAt: 600, progress: 0.5 })],
      [progress('v1', now, { resumeAt: 0, progress: 0.4 })],
      {},
      {},
    );
    expect(remoteZero.items[0].resumeAt).toBe(0);

    const missingResume = mergeProgress(
      [progress('v1', 300, { resumeAt: 70 })],
      [progress('v1', 200, { resumeAt: undefined })],
      {},
      {},
    );
    expect(missingResume.items[0].resumeAt).toBe(70);
    const negativeResume = mergeProgress(
      [progress('v1', 200, { resumeAt: 12 })],
      [progress('v1', 300, { resumeAt: -5 })],
      {},
      {},
    );
    expect(negativeResume.items[0].resumeAt).toBe(12);
  });
});

describe('sync/settings merge', () => {
  const BASE: Settings = {
    ...DEFAULT_SETTINGS,
    sourceLang: 'auto',
    targetLang: 'zh-CN',
    learningLang: 'en',
  };
  const local: Settings = {
    ...BASE,
    sourceLang: 'fr',
    theme: 'dark',
    webdav: { ...BASE.webdav, password: 'local-secret' },
  };
  const remoteSettings: Partial<Settings> = {
    sourceLang: 'auto',
    targetLang: 'ja',
    learningLang: 'en',
    provider: 'deepseek',
    theme: 'light',
    subtitle: { ...BASE.subtitle, fontSize: 31 },
    webdav: { ...BASE.webdav, password: 'remote-secret' },
  };
  const localStamps = { ...stampsForAllKeys(100), sourceLang: 200 };
  const remoteStamps = { ...stampsForAllKeys(150), targetLang: 250 };

  function merge(
    localSettings: Settings,
    localMap: Record<string, number>,
    localAt: number,
    remote: Partial<Settings> | undefined,
    remoteMap: Record<string, number> | undefined,
    remoteAt: number,
  ) {
    return mergeSettings(localSettings, localMap, localAt, remote, remoteMap, remoteAt);
  }

  it('syncs only the language pair', () => {
    expect([...SYNCED_SETTING_KEYS]).toEqual(['sourceLang', 'targetLang', 'learningLang']);
    const payload = pickSyncedSettings(local);
    expect(Object.keys(payload).sort()).toEqual(['learningLang', 'sourceLang', 'targetLang']);
    expect('webdav' in payload).toBe(false);
    expect('theme' in payload).toBe(false);
    expect('subtitle' in payload).toBe(false);
    expect('provider' in payload).toBe(false);
  });

  it('merges per key by newest stamp and ignores non-synced remote fields', () => {
    const merged = merge(local, localStamps, 100, remoteSettings, remoteStamps, 150);
    expect(merged.settings.sourceLang).toBe('fr');
    expect(merged.settings.targetLang).toBe('ja');
    expect(merged.fromRemote).toEqual(['targetLang']);
    expect(merged.stamps).toEqual({ sourceLang: 200, targetLang: 250, learningLang: 150 });
    expect(merged.updatedAt).toBe(250);
    expect(merged.settings.provider).toBe('auto');
    expect(merged.settings.theme).toBe('dark');
    expect(merged.settings.subtitle.fontSize).toBe(BASE.subtitle.fontSize);
  });

  it('lets both devices change different languages without wiping one', () => {
    const merged = merge(
      { ...local, targetLang: 'ko' },
      { ...localStamps, targetLang: 300 },
      100,
      remoteSettings,
      remoteStamps,
      150,
    );
    expect(merged.settings.sourceLang).toBe('fr');
    expect(merged.settings.targetLang).toBe('ko');
  });

  it('reads version 1 files as one timestamp and keeps local on missing v2 keys', () => {
    const v1 = merge(local, localStamps, 100, remoteSettings, undefined, 150);
    expect(v1.settings.sourceLang).toBe('fr');
    expect(v1.settings.targetLang).toBe('ja');
    expect(v1.stamps.targetLang).toBe(150);

    const oldLocal = merge(
      { ...BASE, sourceLang: 'auto' },
      {},
      100,
      { ...BASE, sourceLang: 'es' },
      undefined,
      500,
    );
    expect(oldLocal.settings.sourceLang).toBe('es');

    const missingKey = merge(
      { ...local, sourceLang: 'fr' },
      { ...localStamps, sourceLang: 10 },
      100,
      { targetLang: 'ja' },
      { ...remoteStamps, targetLang: 0 },
      150,
    );
    expect(missingKey.settings.sourceLang).toBe('fr');
  });

  it('reports changed keys outside the synced list', () => {
    const next = { ...local, subtitle: { ...local.subtitle, fontSize: 31 } };
    expect(changedSettingKeys(local, next)).toEqual(['subtitle']);
    expect(changedSettingKeys(local, { ...local, theme: 'light' })).toEqual(['theme']);
    expect(changedSettingKeys(local, { ...local })).toEqual([]);
  });

  it('detects file changes and handles a second 412 merge', () => {
    const merged = merge(local, localStamps, 100, remoteSettings, remoteStamps, 150);
    const payload = {
      updatedAt: merged.updatedAt,
      stamps: merged.stamps,
      settings: pickSyncedSettings(merged.settings),
    };
    const sameRemote = {
      version: 2 as const,
      updatedAt: merged.updatedAt,
      stamps: merged.stamps,
      settings: payload.settings,
    };
    expect(settingsFileChanged(payload, sameRemote)).toBe(false);
    expect(
      settingsFileChanged(
        { ...payload, stamps: { ...payload.stamps, learningLang: 999 } },
        sameRemote,
      ),
    ).toBe(true);
    expect(settingsFileChanged(payload, undefined)).toBe(true);

    const partial = merge(
      { ...local, targetLang: 'zh-CN' },
      { learningLang: 3000 },
      3000,
      { ...remoteSettings, targetLang: 'ja' },
      { ...stampsForAllKeys(2000), targetLang: 2000 },
      2000,
    );
    expect(partial.settings.targetLang).toBe('ja');
    expect(partial.settings.learningLang).toBe(local.learningLang);

    const first = merge(local, localStamps, 100, remoteSettings, remoteStamps, 150);
    const late = { ...BASE, learningLang: 'ja', defaultTab: 'podcast' as const };
    const retry = merge(
      first.settings,
      first.stamps,
      first.updatedAt,
      late,
      { ...stampsForAllKeys(0), learningLang: 400 },
      400,
    );
    expect(retry.settings.learningLang).toBe('ja');
    expect(retry.settings.sourceLang).toBe('fr');
    expect(retry.settings.targetLang).toBe('ja');
    expect(retry.settings.defaultTab).toBe('video');
  });
});

describe('sync/settings import', () => {
  it('round-trips a backup and strips secrets and unknown keys', () => {
    const backup = {
      app: 'Kissly',
      exportedAt: '2026-12-20T00:00:00.000Z',
      settings: {
        ...DEFAULT_SETTINGS,
        provider: 'google',
        theme: 'dark',
        subtitle: { ...DEFAULT_SETTINGS.subtitle, fontSize: 22, unknownSubtitleKey: 'drop' },
        webdav: {
          ...DEFAULT_SETTINGS.webdav,
          url: 'https://dav.example.com',
          username: 'alice',
          password: 'should-not-be-imported',
        },
        unknownTopLevelKey: 'drop',
      },
    };
    const ok = parseSettingsImport('\uFEFF' + JSON.stringify(backup));
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.settings.provider).toBe('google');
      expect(ok.settings.theme).toBe('dark');
      expect(ok.settings.subtitle.fontSize).toBe(22);
      expect(ok.settings.webdav.url).toBe('https://dav.example.com');
      expect(ok.settings.webdav.username).toBe('alice');
      expect(ok.settings.webdav.password).toBe('');
      expect('unknownTopLevelKey' in ok.settings).toBe(false);
      expect('unknownSubtitleKey' in ok.settings.subtitle).toBe(false);
    }
  });

  it('rejects invalid inputs and neutralizes prototype pollution', () => {
    const importError = (raw: string) => {
      const result = parseSettingsImport(raw);
      expect(result.ok).toBe(false);
      return result.ok ? '' : result.error;
    };
    expect(importError('{bad json')).toBe('invalid-json');
    expect(importError('[]')).toBe('invalid-format');
    expect(importError('null')).toBe('invalid-format');
    expect(importError(JSON.stringify({ app: 'Other', settings: {} }))).toBe('invalid-format');
    expect(importError(JSON.stringify({ app: 'Kissly', settings: [] }))).toBe('invalid-format');
    expect(importError(JSON.stringify({ app: 'Kissly', settings: {} }))).toBe('invalid-settings');
    expect(importError(JSON.stringify({ app: 'Kissly', settings: { notASetting: 1 } }))).toBe(
      'invalid-settings',
    );
    expect(importError('x'.repeat(2_000_001))).toBe('invalid-format');

    const hostile = parseSettingsImport(
      '{"app":"Kissly","settings":{"__proto__":{"polluted":true},"theme":"dark","speechRate":99,"subtitle":{"fontSize":999}}}',
    );
    expect(hostile.ok).toBe(true);
    if (hostile.ok) {
      expect(hostile.settings.theme).toBe('dark');
      expect(hostile.settings.speechRate).toBe(2);
      expect(hostile.settings.subtitle.fontSize).toBe(28);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect('polluted' in hostile.settings).toBe(false);
    }
  });
});

describe('sync/webdav profiles', () => {
  it('normalizes profiles, matches ignoring slash/case and upserts in place', () => {
    const profiles = normalizeWebdavProfiles([
      null,
      { id: '', url: 'https://a.example.com' },
      {
        id: 'one',
        name: '',
        providerId: 7,
        url: 'https://a.example.com',
        username: ' A ',
        folder: '/Kissly/',
      },
      { id: 'one', name: 'duplicate', url: 'https://b.example.com' },
      {
        id: 'two',
        name: '备份',
        url: 'https://b.example.com',
        username: 'B',
        folder: 'Backup',
        updatedAt: 'not-a-number',
      },
    ]);
    expect(profiles).toHaveLength(2);
    expect(profiles[0]).toMatchObject({
      id: 'one',
      name: 'WebDAV',
      providerId: '',
      username: 'A',
      folder: 'Kissly',
    });
    expect(profiles[1]).toMatchObject({ id: 'two', folder: 'Backup', updatedAt: 0 });

    const match = findMatchingWebdavProfile(profiles, {
      url: ' https://a.example.com/ ',
      username: 'a',
      folder: '/Kissly/',
    });
    expect(match?.id).toBe('one');
    expect(
      findMatchingWebdavProfile(profiles, {
        url: 'https://a.example.com',
        username: 'a',
        folder: 'Other',
      }),
    ).toBeUndefined();

    const next = upsertWebdavProfile(profiles, {
      ...profiles[0],
      username: 'new@example.com',
      updatedAt: 123,
    });
    expect(next).toHaveLength(2);
    expect(next[0].username).toBe('new@example.com');
    expect(next[0].updatedAt).toBe(123);
    expect(next[1].id).toBe('two');

    const first = newWebdavProfileId();
    const second = newWebdavProfileId();
    expect(first).toMatch(/^webdav-/);
    expect(second).toMatch(/^webdav-/);
    expect(first).not.toBe(second);
  });

  it('only allows https URLs (loopback http exempt)', () => {
    expect(webdavServerUrlError('https://dav.jianguoyun.com/dav/')).toBeNull();
    expect(webdavServerUrlError('  https://webdav.pcloud.com  ')).toBeNull();
    expect(webdavServerUrlError('http://localhost:5005')).toBeNull();
    expect(webdavServerUrlError('http://127.0.0.1:8080/dav')).toBeNull();
    expect(webdavServerUrlError('http://[::1]:5005')).toBeNull();
    expect(webdavServerUrlError('https://nas.example.com:8443/dav')).toBeNull();

    const plainHttp = webdavServerUrlError('http://dav.example.com/dav');
    expect(plainHttp).toContain('https://');
    expect(plainHttp).toBe(t('zh-CN', 'webdav.error.httpsRequiredStrict'));
    expect(webdavServerUrlError('ftp://dav.example.com')).toContain('https://');
    expect(webdavServerUrlError('   ')).toBe(t('zh-CN', 'webdav.error.serverUrlRequired'));
    expect(webdavServerUrlError('not a url')).toBe(t('zh-CN', 'webdav.error.urlInvalid'));
  });

  it('finds provider presets and derives profile names', () => {
    expect(findWebdavProvider('https://app.koofr.net/dav/Koofr/')?.id).toBe('koofr');
    expect(findWebdavProvider('https://dav.jianguoyun.com/dav/')?.id).toBe('jianguoyun');
    expect(findWebdavProvider('https://unknown.example.com')).toBeUndefined();
    expect(webdavProfileNameFor('https://app.koofr.net/dav/Koofr')).toBe('Koofr');
    expect(webdavProfileNameFor('https://www.example.com/dav')).toBe('example.com');
    expect(webdavProfileNameFor('not a url')).toBe(t('zh-CN', 'webdav.profile.defaultName'));
  });

  it('keeps provider preset metadata intact as pure data', () => {
    expect(WEBDAV_PROVIDERS).toHaveLength(6);
    const koofr = WEBDAV_PROVIDERS.find((provider) => provider.id === 'koofr');
    expect(koofr?.name).toBe('Koofr');
    expect(koofr?.url).toBe('https://app.koofr.net/dav/Koofr');
    const jianguoyun = WEBDAV_PROVIDERS.find((provider) => provider.id === 'jianguoyun');
    expect(jianguoyun?.name).toBe('坚果云');
    expect(jianguoyun?.url).toBe('https://dav.jianguoyun.com/dav/');
  });

  it('resolves provider preset copy through three-language catalog keys', () => {
    const langs = ['zh-CN', 'zh-TW', 'en-US'] as const;
    const copyFields = ['userPlaceholder', 'passwordLabel', 'passwordPlaceholder', 'helpLabel'];
    const placeholders = (text: string) =>
      [...text.matchAll(/\{(\w+)\}/g)]
        .map((match) => match[1])
        .sort()
        .join(',');

    for (const provider of WEBDAV_PROVIDERS) {
      const fields = provider.note ? [...copyFields, 'note'] : copyFields;
      for (const field of fields) {
        const key = provider[field as keyof typeof provider];
        expect(typeof key).toBe('string');
        const resolved = langs.map((lang) => providerCopy(String(key), lang));
        expect(resolved.every((text) => text.length > 0)).toBe(true);
        // catalog hit: zh-CN copy must not fall back to the raw key itself
        expect(resolved[0]).not.toBe(key);
        // placeholders must align across languages
        expect(new Set(resolved.map(placeholders)).size).toBe(1);
      }
    }
  });

  it('localizes WebDAV validation messages and the default profile name', () => {
    setRuntimeLang('en-US');
    expect(webdavServerUrlError('   ')).toBe('Enter WebDAV server URL');
    expect(webdavServerUrlError('not a url')).toBe(
      'Invalid WebDAV URL. Enter a full URL starting with https://.',
    );
    expect(webdavServerUrlError('http://dav.example.com/dav')).toContain('https://');
    expect(webdavProfileNameFor('not a url')).toBe('Custom WebDAV');
    expect(validateWebdavConfig({ url: '', username: 'u', password: 'p' })?.message).toBe(
      'Enter WebDAV URL',
    );

    setRuntimeLang('zh-TW');
    expect(webdavServerUrlError('   ')).toBe('請填寫 WebDAV 伺服器地址');
    expect(webdavProfileNameFor('not a url')).toBe('自訂 WebDAV');

    setRuntimeLang('zh-CN');
    expect(webdavServerUrlError('   ')).toBe('请填写 WebDAV 服务器地址');
    expect(webdavProfileNameFor('not a url')).toBe('自定义 WebDAV');
  });
});

describe('settings sync metadata persistence', () => {
  const metaKey = 'appShell.settingsSyncMeta.v1';
  const legacyStampsKey = 'appShell.settingsSyncStamps.v1';
  const legacyUpdatedKey = 'appShell.settingsSyncUpdatedAt.v1';

  it('drops invalid stamps and derives updatedAt from the newest stamp', () => {
    const meta = normalizeSettingsMeta({ sourceLang: 500, targetLang: NaN, learningLang: 0 }, 200);
    expect(meta.stamps).toEqual({ sourceLang: 500 });
    expect(meta.updatedAt).toBe(500);
  });

  it('keeps a newer legacy file timestamp when it outruns the stamps', () => {
    const meta = normalizeSettingsMeta({ sourceLang: 100 }, 800);
    expect(meta.updatedAt).toBe(800);
  });

  it('reads empty defaults when no metadata exists', async () => {
    const kv = createMemoryKeyValueStore();
    await expect(readSettingsSyncMeta(kv)).resolves.toEqual({ stamps: {}, updatedAt: 0 });
  });

  it('falls back to the legacy two keys', async () => {
    const kv = createMemoryKeyValueStore({
      [legacyStampsKey]: { sourceLang: 120, targetLang: 90, learningLang: 90 },
      [legacyUpdatedKey]: 120,
    });
    const meta = await readSettingsSyncMeta(kv);
    expect(meta.stamps).toEqual({ sourceLang: 120, targetLang: 90, learningLang: 90 });
    expect(meta.updatedAt).toBe(120);
  });

  it('prefers the combined record over stale legacy keys', async () => {
    const kv = createMemoryKeyValueStore({
      [metaKey]: {
        stamps: { sourceLang: 300, targetLang: 100, learningLang: 100 },
        updatedAt: 300,
      },
      [legacyStampsKey]: { sourceLang: 10 },
      [legacyUpdatedKey]: 10,
    });
    const meta = await readSettingsSyncMeta(kv);
    expect(meta.stamps.sourceLang).toBe(300);
    expect(meta.updatedAt).toBe(300);
  });

  it('writes a single combined record and rejects on storage failure', async () => {
    const kv = createMemoryKeyValueStore();
    await writeSettingsSyncMeta(kv, {
      stamps: { sourceLang: 220, targetLang: 180, learningLang: 180 },
      updatedAt: 220,
    });
    const snapshot = kv.snapshot();
    expect(Object.keys(snapshot)).toEqual([metaKey]);
    expect(snapshot[metaKey]).toEqual({
      stamps: { sourceLang: 220, targetLang: 180, learningLang: 180 },
      updatedAt: 220,
    });

    kv.failWrites(new Error('disk full'));
    await expect(writeSettingsSyncMeta(kv, { stamps: {}, updatedAt: 1 })).rejects.toBeTruthy();
  });
});
