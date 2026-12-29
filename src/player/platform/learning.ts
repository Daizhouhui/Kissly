import type { Cue } from '../../core/captions';
import {
  ok,
  type AppError,
  type HttpClient,
  type KeyValueStore,
  type Logger,
  type Result,
} from '../../core/foundation';
import { createFreeDictionaryProvider } from '../../core/dictionary';
import {
  createFavoritesRepository,
  createHistoryRepository,
  createSentenceFavoritesRepository,
  createVocabularyRepository,
  createWordEntry,
  createWordLookup,
  resumeTarget,
  vocabularyKey,
  type HistoryPatch,
  type WordLookupResult,
  type WordTranslatePort,
} from '../../core/learning';
import type {
  CueFavoriteToggleResult,
  VocabularyToggleResult,
  VocabularyWordInput,
} from '../state/platform';
import { readLegacyAppState } from './legacy';

export type PlayerLearningStore = {
  loadResumeAt(videoId: string): Promise<number>;
  record(patch: HistoryPatch, now: number): Promise<void>;
  isFavorite(videoId: string): Promise<boolean>;
  toggleFavorite(input: { videoId: string; title: string; author: string }): Promise<boolean>;
  isCueFavorite(videoId: string, cueStart: number): Promise<boolean>;
  toggleCueFavorite(input: {
    videoId: string;
    title: string;
    author: string;
    cue: Cue;
  }): Promise<CueFavoriteToggleResult>;
  loadVocabularyWords(): Promise<string[]>;
  lookupWord(
    rawWord: string,
    sentence: string,
    targetLang: string,
  ): Promise<Result<WordLookupResult, AppError>>;
  toggleVocabularyWord(
    input: VocabularyWordInput,
  ): Promise<Result<VocabularyToggleResult, AppError>>;
};

function thumbnailFor(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function cueFavoriteId(videoId: string, start: number): string {
  return `${videoId}:${start.toFixed(2)}`;
}

export function createPlayerLearningStore(options: {
  kv: KeyValueStore;
  translateWord: WordTranslatePort;
  http?: HttpClient;
  logger?: Logger;
}): PlayerLearningStore {
  const history = createHistoryRepository({ kv: options.kv, logger: options.logger });
  const favorites = createFavoritesRepository({ kv: options.kv, logger: options.logger });
  const sentences = createSentenceFavoritesRepository({ kv: options.kv, logger: options.logger });
  const vocabulary = createVocabularyRepository({ kv: options.kv, logger: options.logger });
  const dictionaryProvider = options.http
    ? createFreeDictionaryProvider({ http: options.http, logger: options.logger })
    : undefined;
  const wordLookup = createWordLookup({
    kv: options.kv,
    translate: options.translateWord,
    http: options.http,
    logger: options.logger,
    dictionaryProvider,
  });
  const ready = (async () => {
    const imported = await options.kv.get<boolean>('legacyImported');
    if (imported) return;
    const legacy = await readLegacyAppState();
    if (!legacy) return;
    const results = await Promise.all([
      history.importLegacy(legacy),
      favorites.importLegacy(legacy),
      sentences.importLegacy(legacy),
      vocabulary.importLegacy(legacy),
    ]);
    if (results.every((result) => result.ok)) {
      try {
        await options.kv.set('legacyImported', true);
      } catch (error) {
        options.logger?.warn('legacy imported flag write failed', undefined, error);
      }
    }
  })();

  return {
    async loadResumeAt(videoId) {
      await ready;
      const listed = await history.list();
      if (!listed.ok) return 0;
      const item = listed.value.find((entry) => entry.videoId === videoId);
      return item ? resumeTarget(item) : 0;
    },
    async record(patch, now) {
      await ready;
      const result = await history.record(patch, now);
      if (!result.ok) options.logger?.warn('history record failed', { videoId: patch.videoId });
    },
    async isFavorite(videoId) {
      await ready;
      const snapshot = await favorites.snapshot();
      if (!snapshot.ok) return false;
      return snapshot.value.items.some((item) => item.videoId === videoId);
    },
    async toggleFavorite(input) {
      await ready;
      const snapshot = await favorites.snapshot();
      if (!snapshot.ok) return false;
      const exists = snapshot.value.items.some((item) => item.videoId === input.videoId);
      if (exists) {
        const removed = await favorites.remove(input.videoId);
        return removed.ok ? false : true;
      }
      const toggled = await favorites.toggle({
        videoId: input.videoId,
        title: input.title || input.videoId,
        author: input.author,
        thumbnail: thumbnailFor(input.videoId),
        savedAt: Date.now(),
      });
      return toggled.ok ? toggled.value.added : false;
    },
    async isCueFavorite(videoId, cueStart) {
      await ready;
      const snapshot = await sentences.snapshot();
      if (!snapshot.ok) return false;
      return snapshot.value.items.some((item) => item.id === cueFavoriteId(videoId, cueStart));
    },
    async toggleCueFavorite(input) {
      await ready;
      const snapshot = await sentences.snapshot();
      if (!snapshot.ok) return 'removed';
      const id = cueFavoriteId(input.videoId, input.cue.start);
      const exists = snapshot.value.items.some((item) => item.id === id);
      if (exists) {
        const removed = await sentences.remove(id);
        return removed.ok ? 'removed' : 'added';
      }
      const toggled = await sentences.toggle({
        id,
        videoId: input.videoId,
        videoTitle: input.title || input.videoId,
        videoAuthor: input.author,
        thumbnail: thumbnailFor(input.videoId),
        start: input.cue.start,
        end: input.cue.end,
        text: input.cue.text,
        translation: input.cue.translation,
        savedAt: Date.now(),
      });
      if (!toggled.ok) return 'removed';
      if (toggled.value.result === 'limit') return 'limit';
      return toggled.value.result === 'added' ? 'added' : 'removed';
    },
    async loadVocabularyWords() {
      await ready;
      const listed = await vocabulary.list();
      if (!listed.ok) return [];
      return listed.value.map((entry) => vocabularyKey(entry.word));
    },
    async lookupWord(rawWord, sentence, targetLang) {
      await ready;
      return wordLookup.lookup(rawWord, sentence, { targetLang });
    },
    async toggleVocabularyWord(input) {
      await ready;
      const entry = createWordEntry({
        word: input.word,
        meaning: input.meaning,
        sentence: input.sentence,
        videoId: input.videoId,
        videoTitle: input.videoTitle,
        phoneticUs: input.phoneticUs,
        phoneticUk: input.phoneticUk,
        now: input.now,
      });
      const toggled = await vocabulary.toggle(entry);
      if (!toggled.ok) return toggled;
      return ok(toggled.value.result);
    },
  };
}
