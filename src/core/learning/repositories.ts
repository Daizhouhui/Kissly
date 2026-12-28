import type { Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { err, ok, type Result } from '../foundation/result';
import {
  createFavoritesRepository,
  FAVORITES_STORAGE_KEY,
  type FavoritesRepository,
} from './favoritesRepository';
import {
  createHistoryRepository,
  HISTORY_STORAGE_KEY,
  type HistoryRepository,
} from './historyRepository';
import {
  createSentenceFavoritesRepository,
  SENTENCE_FAVORITES_STORAGE_KEY,
  type SentenceFavoritesRepository,
} from './sentenceFavoritesRepository';
import type { ReviewScheduler } from './srs';
import {
  createVocabularyRepository,
  VOCABULARY_STORAGE_KEY,
  type VocabularyRepository,
} from './vocabularyRepository';

export type LearningStorageKeys = {
  vocabulary?: string;
  sentences?: string;
  favorites?: string;
  history?: string;
};

export type LearningRepositoryOptions = {
  kv: KeyValueStore;
  clock?: Clock;
  scheduler?: ReviewScheduler;
  logger?: Logger;
  storageKeys?: LearningStorageKeys;
};

export type LegacyLearningSnapshot = {
  vocabulary?: unknown;
  vocabularyTombstones?: unknown;
  sentenceFavorites?: unknown;
  sentenceTombstones?: unknown;
  favorites?: unknown;
  favoriteTombstones?: unknown;
  history?: unknown;
  historyTombstones?: unknown;
};

export type LegacyImportSummary = {
  vocabulary: number;
  sentences: number;
  favorites: number;
  history: number;
};

export type LearningRepositories = {
  vocabulary: VocabularyRepository;
  sentences: SentenceFavoritesRepository;
  favorites: FavoritesRepository;
  history: HistoryRepository;
  /** Import the legacy `kissmobile.app` store slices (idempotent union). */
  importLegacy(raw: unknown): Promise<Result<LegacyImportSummary>>;
};

export function createLearningRepositories(
  options: LearningRepositoryOptions,
): LearningRepositories {
  const keys = options.storageKeys ?? {};
  const vocabulary = createVocabularyRepository({
    kv: options.kv,
    clock: options.clock,
    scheduler: options.scheduler,
    logger: options.logger,
    storageKey: keys.vocabulary ?? VOCABULARY_STORAGE_KEY,
  });
  const sentences = createSentenceFavoritesRepository({
    kv: options.kv,
    clock: options.clock,
    logger: options.logger,
    storageKey: keys.sentences ?? SENTENCE_FAVORITES_STORAGE_KEY,
  });
  const favorites = createFavoritesRepository({
    kv: options.kv,
    clock: options.clock,
    logger: options.logger,
    storageKey: keys.favorites ?? FAVORITES_STORAGE_KEY,
  });
  const history = createHistoryRepository({
    kv: options.kv,
    clock: options.clock,
    logger: options.logger,
    storageKey: keys.history ?? HISTORY_STORAGE_KEY,
  });

  return {
    vocabulary,
    sentences,
    favorites,
    history,
    async importLegacy(raw) {
      const [vocab, sentence, favorite, historyResult] = await Promise.all([
        vocabulary.importLegacy(raw),
        sentences.importLegacy(raw),
        favorites.importLegacy(raw),
        history.importLegacy(raw),
      ]);
      if (!vocab.ok) return err(vocab.error);
      if (!sentence.ok) return err(sentence.error);
      if (!favorite.ok) return err(favorite.error);
      if (!historyResult.ok) return err(historyResult.error);
      return ok({
        vocabulary: vocab.value.length,
        sentences: sentence.value.length,
        favorites: favorite.value.length,
        history: historyResult.value.length,
      });
    },
  };
}
