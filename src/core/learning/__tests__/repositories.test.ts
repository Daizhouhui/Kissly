import { createManualClock } from '../../foundation/clock';
import { createMemoryKeyValueStore, type KeyValueStore } from '../../foundation/kv';
import { createLogBuffer, createLogger } from '../../foundation/log';
import {
  createFavoritesRepository,
  createHistoryRepository,
  createLearningRepositories,
  createSentenceFavoritesRepository,
  createVocabularyRepository,
  createWordEntry,
  FAVORITES_STORAGE_KEY,
  HISTORY_LIMIT,
  HISTORY_STORAGE_KEY,
  mergeTombstones,
  normalizeFavoriteList,
  normalizeHistoryList,
  normalizeSentenceList,
  normalizeTombstones,
  normalizeVocabularyEntry,
  normalizeVocabularyList,
  SENTENCE_FAVORITE_LIMIT,
  SENTENCE_FAVORITES_STORAGE_KEY,
  tombstonesChanged,
  VOCABULARY_LIMIT,
  VOCABULARY_STORAGE_KEY,
  type SentenceFavorite,
  type VocabularyMastery,
  type WordEntry,
} from '../index';

function word(wordText: string, now = 1000): WordEntry {
  return createWordEntry({ word: wordText, meaning: `${wordText} meaning`, videoId: 'v1', now });
}

function alphaWord(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(97 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `word${out}`;
}

function sentence(id: string, savedAt = 1000): SentenceFavorite {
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
  };
}

describe('learning/normalize', () => {
  it('repairs or drops malformed rows and tombstones', () => {
    expect(
      normalizeVocabularyList([null, { word: '' }, { word: ' Apple ', createdAt: 'x' }]),
    ).toEqual([
      expect.objectContaining({ id: 'w:apple', word: 'apple', mastery: 'new', createdAt: 0 }),
    ]);
    expect(
      normalizeSentenceList([
        { id: 's1', videoId: 'v', text: 'hi' },
        { id: 's1', videoId: 'v', text: 'dup' },
        null,
      ]),
    ).toHaveLength(1);
    expect(
      normalizeFavoriteList([{ videoId: '' }, { videoId: 'B', savedAt: 'nope' }, null]),
    ).toEqual([expect.objectContaining({ videoId: 'B', savedAt: 0 })]);
    expect(
      normalizeHistoryList([{ videoId: 'v1', progress: 5, resumeAt: -1, duration: -3 }]),
    ).toEqual([
      expect.objectContaining({
        videoId: 'v1',
        progress: 1,
        resumeAt: undefined,
        duration: undefined,
      }),
    ]);
    expect(normalizeTombstones({ a: 10, b: 'x', c: -1, '': 5 })).toEqual({ a: 10 });
    expect(mergeTombstones({ a: 20 }, { a: 50, b: 30 })).toEqual({ a: 50, b: 30 });
    expect(tombstonesChanged({ a: 1 }, { a: 1 })).toBe(false);
    expect(tombstonesChanged({ a: 1 }, { a: 2 })).toBe(true);
  });

  it('keeps all five mastery values and falls back to new for unknown mastery', () => {
    const masteryOf = (raw: unknown) =>
      normalizeVocabularyEntry({ word: 'x', mastery: raw })?.mastery ?? 'new';
    expect(masteryOf('new')).toBe('new');
    expect(masteryOf('learning')).toBe('learning');
    expect(masteryOf('reviewing')).toBe('reviewing');
    expect(masteryOf('familiar')).toBe('familiar');
    expect(masteryOf('known')).toBe('known');
    expect(masteryOf('bogus')).toBe('new');
    expect(masteryOf(undefined)).toBe('new');
    const first = normalizeVocabularyEntry({ word: 'x', mastery: 'reviewing' });
    expect(normalizeVocabularyEntry(first)?.mastery).toBe('reviewing');
  });
});

describe('learning/vocabularyRepository', () => {
  it('adds, updates, toggles, removes and persists vocabulary', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(5_000);
    const repo = createVocabularyRepository({ kv, clock });

    expect(await repo.list()).toEqual({ ok: true, value: [] });
    const added = await repo.add(word('apple'));
    expect(added.ok && added.value.map((item) => item.word)).toEqual(['apple']);
    const updated = await repo.update('w:apple', { meaning: '苹果' });
    expect(updated.ok && updated.value[0].meaning).toBe('苹果');
    expect(updated.ok && updated.value[0].updatedAt).toBe(5_000);

    const toggledOff = await repo.toggle(word('apple'));
    expect(toggledOff.ok && toggledOff.value.result).toBe('removed');
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ 'w:apple': 5_000 });

    const toggledOn = await repo.toggle(word('apple'));
    expect(toggledOn.ok && toggledOn.value.result).toBe('added');
    const after = await repo.snapshot();
    expect(after.ok && after.value.tombstones).toEqual({});

    const removed = await repo.remove('w:apple');
    expect(removed.ok && removed.value).toEqual([]);
    expect(await repo.remove('w:missing')).toEqual({ ok: true, value: [] });

    const reloaded = createVocabularyRepository({ kv, clock });
    const listed = await reloaded.list();
    expect(listed.ok && listed.value).toEqual([]);
    const reloadedSnapshot = await reloaded.snapshot();
    expect(reloadedSnapshot.ok && reloadedSnapshot.value.tombstones).toEqual({ 'w:apple': 5_000 });
  });

  it('reviews words through the scheduler and reports due/summary', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(10_000);
    const repo = createVocabularyRepository({ kv, clock });
    await repo.add(word('apple', 1_000));
    const reviewed = await repo.review('w:apple', 'known', 10_000);
    expect(reviewed.ok && reviewed.value?.mastery).toBe('known');
    expect(reviewed.ok && reviewed.value?.dueAt).toBe(10_000 + 24 * 60 * 60 * 1000);
    expect(await repo.review('w:missing', 'known')).toEqual({ ok: true, value: undefined });
    const due = await repo.due(10_000);
    expect(due.ok && due.value).toEqual([]);
    const summary = await repo.summary(10_000);
    expect(summary.ok && summary.value).toEqual({
      total: 1,
      due: 0,
      learning: 0,
      known: 1,
      new: 0,
      reviewing: 0,
      familiar: 0,
    });
  });

  it('allows manual mastery changes to reviewing/familiar and rejects invalid mastery', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createVocabularyRepository({ kv });
    await repo.add(word('apple'));
    const reviewing = await repo.update('w:apple', { mastery: 'reviewing' });
    expect(reviewing.ok && reviewing.value[0].mastery).toBe('reviewing');
    const familiar = await repo.update('w:apple', { mastery: 'familiar' });
    expect(familiar.ok && familiar.value[0].mastery).toBe('familiar');
    const invalid = await repo.update('w:apple', { mastery: 'bogus' as VocabularyMastery });
    expect(invalid.ok).toBe(false);
    const persisted = await repo.list();
    expect(persisted.ok && persisted.value[0].mastery).toBe('familiar');
  });

  it('enforces the vocabulary limit and exports CSV/Anki', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createVocabularyRepository({ kv });
    const items = Array.from({ length: VOCABULARY_LIMIT }, (_, index) =>
      word(alphaWord(index), index),
    );
    await repo.replaceFromSync(items, {});
    const limited = await repo.toggle(word('overflow'));
    expect(limited.ok && limited.value.result).toBe('limit');
    const csv = await repo.exportCsv();
    expect(csv.ok && csv.value.startsWith('\uFEFF')).toBe(true);
    const tsv = await repo.exportAnkiTsv();
    expect(tsv.ok && tsv.value.includes('\t')).toBe(true);
  });

  it('imports legacy store slices idempotently and merges tombstones', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createVocabularyRepository({ kv });
    await repo.add(word('local'));
    const legacy = {
      vocabulary: [
        {
          word: 'apple',
          meaning: '苹果',
          createdAt: 10,
          mastery: 'known',
          reviewCount: 2,
          dueAt: 20,
        },
        { word: 'local', meaning: 'old' },
      ],
      vocabularyTombstones: { gone: 99 },
    };
    const imported = await repo.importLegacy(legacy);
    expect(imported.ok && imported.value.map((item) => item.word).sort()).toEqual([
      'apple',
      'local',
    ]);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ gone: 99 });
    const again = await repo.importLegacy(legacy);
    expect(again.ok && again.value.length).toBe(2);
  });

  it('returns storage errors instead of throwing', async () => {
    const buffer = createLogBuffer(10);
    const logger = createLogger({ buffer, minLevel: 'debug' });
    const failing: KeyValueStore = {
      get: async () => {
        throw new Error('read failed');
      },
      set: async () => {
        throw new Error('write failed');
      },
      delete: async () => undefined,
      keys: async () => [],
    };
    const repo = createVocabularyRepository({ kv: failing, logger });
    const listed = await repo.list();
    expect(listed.ok).toBe(false);
    expect(buffer.entries().some((entry) => entry.level === 'warn')).toBe(true);

    const kv = createMemoryKeyValueStore();
    kv.failWrites(new Error('disk full'));
    const writeRepo = createVocabularyRepository({ kv });
    const added = await writeRepo.add(word('apple'));
    expect(added.ok).toBe(false);
    expect(await writeRepo.list()).toEqual({ ok: true, value: [] });
  });

  it('refreshes cached snapshots when a sibling repository writes', async () => {
    const kv = createMemoryKeyValueStore();
    const appRepo = createVocabularyRepository({ kv });
    const playerRepo = createVocabularyRepository({ kv });
    expect(await appRepo.list()).toEqual({ ok: true, value: [] });
    await playerRepo.add(word('understand'));
    const listed = await appRepo.list();
    expect(listed.ok && listed.value.map((entry) => entry.word)).toEqual(['understand']);
    await playerRepo.remove('w:understand');
    const afterRemove = await appRepo.list();
    expect(afterRemove.ok && afterRemove.value).toEqual([]);
  });
});

describe('learning/sentenceFavoritesRepository', () => {
  it('toggles, removes and enforces the 500 cap', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(2_000);
    const repo = createSentenceFavoritesRepository({ kv, clock });
    const added = await repo.toggle(sentence('s1'));
    expect(added.ok && added.value.result).toBe('added');
    const removed = await repo.toggle(sentence('s1'));
    expect(removed.ok && removed.value.result).toBe('removed');
    expect(await repo.remove('s1')).toEqual({ ok: true, value: [] });

    await repo.toggle(sentence('s2'));
    await repo.toggle(sentence('s3'));
    const many = await repo.removeMany(['s2', 's3']);
    expect(many.ok && many.value).toEqual([]);

    const full = Array.from({ length: SENTENCE_FAVORITE_LIMIT }, (_, index) =>
      sentence(`s${index}`, index),
    );
    await repo.replaceFromSync(full, {});
    const overflow = await repo.toggle(sentence('overflow'));
    expect(overflow.ok && overflow.value.result).toBe('limit');
  });

  it('imports legacy sentence favorites and tombstones', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createSentenceFavoritesRepository({ kv });
    const result = await repo.importLegacy({
      sentenceFavorites: [sentence('s1', 10), sentence('s2', 20)],
      sentenceTombstones: { s3: 30 },
    });
    expect(result.ok && result.value.length).toBe(2);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ s3: 30 });
  });
});

describe('learning/favoritesRepository', () => {
  it('toggles video favorites and tracks tombstones', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(3_000);
    const repo = createFavoritesRepository({ kv, clock });
    const fav = { videoId: 'v1', title: 'Video', author: 'Author', savedAt: 100 };
    const added = await repo.toggle(fav);
    expect(added.ok && added.value.added).toBe(true);
    const removed = await repo.toggle(fav);
    expect(removed.ok && removed.value.added).toBe(false);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ v1: 3_000 });

    await repo.toggle(fav);
    await repo.toggle({ ...fav, videoId: 'v2' });
    const many = await repo.removeMany(['v1', 'v2']);
    expect(many.ok && many.value).toEqual([]);
    expect(await repo.remove('missing')).toEqual({ ok: true, value: [] });
  });

  it('imports legacy favorites', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createFavoritesRepository({ kv });
    const result = await repo.importLegacy({
      favorites: [{ videoId: 'v1', title: 'A', author: 'B', savedAt: 5 }],
      favoriteTombstones: { v2: 7 },
    });
    expect(result.ok && result.value.map((item) => item.videoId)).toEqual(['v1']);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ v2: 7 });
  });
});

describe('learning/historyRepository', () => {
  it('records merged history, removes, clears and caps at 120', async () => {
    const kv = createMemoryKeyValueStore();
    const clock = createManualClock(1_000);
    const repo = createHistoryRepository({ kv, clock });
    await repo.record(
      { videoId: 'v1', title: 'Video 1', progress: 0.2, resumeAt: 20, duration: 100 },
      1_000,
    );
    await repo.record({ videoId: 'v1', progress: 0.5, resumeAt: 50 }, 2_000);
    const listed = await repo.list();
    expect(listed.ok && listed.value[0]).toEqual(
      expect.objectContaining({ videoId: 'v1', progress: 0.5, resumeAt: 50, savedAt: 1_000 }),
    );

    await repo.remove(['v1']);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ v1: 1_000 });

    await repo.record({ videoId: 'v1', progress: 0.1 }, 3_000);
    const afterRewatch = await repo.snapshot();
    expect(afterRewatch.ok && afterRewatch.value.tombstones).toEqual({});

    await repo.clear();
    expect(await repo.list()).toEqual({ ok: true, value: [] });

    const many = Array.from({ length: HISTORY_LIMIT + 10 }, (_, index) => ({
      videoId: `v${index}`,
      title: `Video ${index}`,
      author: 'A',
      savedAt: index,
      lastWatchedAt: index,
      progress: 0.5,
    }));
    await repo.replaceFromSync(many, {});
    const capped = await repo.list();
    expect(capped.ok && capped.value.length).toBe(HISTORY_LIMIT);
  });

  it('rejects invalid patches and imports legacy history', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createHistoryRepository({ kv });
    const invalid = await repo.record({ videoId: '' });
    expect(invalid.ok).toBe(false);
    const imported = await repo.importLegacy({
      history: [{ videoId: 'v1', title: 'T', lastWatchedAt: 10, progress: 0.3 }],
      historyTombstones: { v2: 20 },
    });
    expect(imported.ok && imported.value.length).toBe(1);
    const snapshot = await repo.snapshot();
    expect(snapshot.ok && snapshot.value.tombstones).toEqual({ v2: 20 });
  });
});

describe('learning/repositories factory', () => {
  it('creates all repositories with default keys and imports a legacy snapshot', async () => {
    const kv = createMemoryKeyValueStore();
    const repos = createLearningRepositories({ kv });
    const summary = await repos.importLegacy({
      vocabulary: [{ word: 'apple', meaning: '苹果', createdAt: 1 }],
      sentenceFavorites: [sentence('s1', 2)],
      favorites: [{ videoId: 'v1', title: 'T', author: 'A', savedAt: 3 }],
      history: [{ videoId: 'v1', title: 'T', lastWatchedAt: 4, progress: 0.2 }],
    });
    expect(summary).toEqual({
      ok: true,
      value: { vocabulary: 1, sentences: 1, favorites: 1, history: 1 },
    });
    const keys = await kv.keys();
    expect(keys.sort()).toEqual(
      [
        FAVORITES_STORAGE_KEY,
        HISTORY_STORAGE_KEY,
        SENTENCE_FAVORITES_STORAGE_KEY,
        VOCABULARY_STORAGE_KEY,
      ].sort(),
    );
  });

  it('supports custom storage keys and propagates import failures', async () => {
    const kv = createMemoryKeyValueStore();
    const repos = createLearningRepositories({
      kv,
      storageKeys: { vocabulary: 'custom.vocab' },
    });
    await repos.vocabulary.add(word('apple'));
    expect((await kv.keys()).includes('custom.vocab')).toBe(true);

    const failing: KeyValueStore = {
      get: async () => undefined,
      set: async () => {
        throw new Error('nope');
      },
      delete: async () => undefined,
      keys: async () => [],
    };
    const broken = createLearningRepositories({ kv: failing });
    const result = await broken.importLegacy({ vocabulary: [{ word: 'apple' }] });
    expect(result.ok).toBe(false);
  });
});

describe('learning repository write serialization', () => {
  it('serializes concurrent vocabulary adds across sibling instances', async () => {
    const kv = createMemoryKeyValueStore();
    const appRepo = createVocabularyRepository({ kv });
    const playerRepo = createVocabularyRepository({ kv });
    const results = await Promise.all([
      appRepo.add(word('apple')),
      playerRepo.add(word('banana')),
      appRepo.add(word('cherry')),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    const listed = await appRepo.list();
    expect(listed.ok && listed.value.map((item) => item.word).sort()).toEqual([
      'apple',
      'banana',
      'cherry',
    ]);
    const stored = await kv.get<{ items?: unknown[] }>(VOCABULARY_STORAGE_KEY);
    expect(stored?.items).toHaveLength(3);
  });

  it('serializes concurrent reviews on different vocabulary entries', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createVocabularyRepository({ kv, clock: createManualClock(10_000) });
    await repo.add(word('apple'));
    await repo.add(word('banana'));
    const results = await Promise.all([
      repo.review('w:apple', 'known', 20_000),
      repo.review('w:banana', 'fuzzy', 20_000),
    ]);
    expect(results.every((result) => result.ok && result.value?.reviewCount === 1)).toBe(true);
    const listed = await repo.list();
    expect(listed.ok && listed.value.every((item) => item.reviewCount === 1)).toBe(true);
  });

  it('keeps prior state and keeps draining the queue after a failed write', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createVocabularyRepository({ kv });
    await repo.add(word('apple'));
    kv.failWrites(new Error('disk full'));
    const failed = await repo.add(word('banana'));
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.kind).toBe('storage');
    expect(await repo.list()).toEqual({
      ok: true,
      value: [expect.objectContaining({ word: 'apple' })],
    });

    kv.clearFailures();
    const [second, third] = await Promise.all([repo.add(word('cherry')), repo.add(word('date'))]);
    expect(second.ok && third.ok).toBe(true);
    const listed = await repo.list();
    expect(listed.ok && listed.value.map((item) => item.word).sort()).toEqual([
      'apple',
      'cherry',
      'date',
    ]);
  });

  it('serializes concurrent favorite toggles', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createFavoritesRepository({ kv, clock: createManualClock(1_000) });
    const fav = (id: string) => ({ videoId: id, title: id, author: 'A', savedAt: 1 });
    await Promise.all([repo.toggle(fav('v1')), repo.toggle(fav('v2')), repo.toggle(fav('v3'))]);
    const listed = await repo.list();
    expect(listed.ok && listed.value.map((item) => item.videoId).sort()).toEqual([
      'v1',
      'v2',
      'v3',
    ]);
  });

  it('serializes concurrent sentence favorite toggles', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createSentenceFavoritesRepository({ kv, clock: createManualClock(1_000) });
    await Promise.all([
      repo.toggle(sentence('s1')),
      repo.toggle(sentence('s2')),
      repo.toggle(sentence('s3')),
    ]);
    const listed = await repo.list();
    expect(listed.ok && listed.value.map((item) => item.id).sort()).toEqual(['s1', 's2', 's3']);
  });

  it('serializes concurrent history records', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createHistoryRepository({ kv, clock: createManualClock(1_000) });
    await Promise.all([
      repo.record({ videoId: 'v1', title: 'One', progress: 0.2 }, 1_000),
      repo.record({ videoId: 'v2', title: 'Two', progress: 0.3 }, 1_001),
      repo.record({ videoId: 'v3', title: 'Three', progress: 0.4 }, 1_002),
    ]);
    const listed = await repo.list();
    expect(listed.ok && listed.value.map((item) => item.videoId).sort()).toEqual([
      'v1',
      'v2',
      'v3',
    ]);
  });
});
