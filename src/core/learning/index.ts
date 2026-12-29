export type {
  CollectionSnapshot,
  CueLike,
  CueTokenLike,
  FavoriteItem,
  HistoryItem,
  HistoryPatch,
  KaraokeState,
  ReviewGrade,
  ReviewResult,
  SentenceFavorite,
  ToggleResult,
  Tombstones,
  VocabularyMastery,
  VocabularySummary,
  VocabularyWordToken,
  WordBook,
  WordEntry,
} from './types';
export { DEFAULT_BOOK_ID, HISTORY_LIMIT, SENTENCE_FAVORITE_LIMIT, VOCABULARY_LIMIT } from './types';

export {
  createWordEntry,
  deriveLemma,
  mergeWordEntry,
  normalizeWord,
  sanitizeFilename,
  vocabularyId,
  vocabularyKey,
  vocabularyToAnkiTsv,
  vocabularyToCsv,
  type NewWordInput,
} from './vocabulary';

export {
  DAY_MS,
  REVIEW_INTERVAL_DAYS,
  createFixedIntervalScheduler,
  defaultReviewScheduler,
  dueWordCount,
  isWordDue,
  reviewQueue,
  scheduleReview,
  vocabularySummary,
  type ReviewScheduler,
} from './srs';

export {
  buildVocabularyWordSet,
  cueHasVocabularyWord,
  cueWordTokens,
  shouldRenderRichOverlay,
  tokenKaraokeState,
  tokenizeText,
} from './tokens';

export {
  clamp01,
  finiteOr,
  mergeTombstones,
  normalizeFavorite,
  normalizeFavoriteList,
  normalizeHistoryEntry,
  normalizeHistoryList,
  normalizeSentence,
  normalizeSentenceList,
  normalizeTombstones,
  normalizeVocabularyEntry,
  normalizeVocabularyList,
  tombstonesChanged,
} from './normalize';

export {
  inContinueWatching,
  mergeHistoryEntry,
  parseStartAt,
  remainingSeconds,
  resumeAtOf,
  resumeTarget,
  watchedFraction,
} from './history';

export { computeLearningStats, dayKeyOf, type LearningStats } from './stats';

export {
  DAILY_REMINDER_ID,
  computeDailyProgress,
  computeTodayProgress,
  dailyGoalProgressCopy,
  dayStartTimestamp,
  formatReminderTime,
  isValidReminderTime,
  nextReminderAt,
  parseReminderTime,
  reminderCopy,
  studyPlanCopy,
  syncDailyReminder,
  type DailyProgress,
  type ReminderClock,
  type ReminderNotificationPort,
  type ReminderSyncResult,
  type StudyPlanLang,
} from './plan';

export {
  createSpeechController,
  normalizeSpeechText,
  resolveSpeechOptions,
  type SpeechController,
  type SpeechOptions,
  type SpeechState,
  type SpeechSynthesizer,
} from './speech';

export {
  INITIAL_SHADOWING_STATE,
  createShadowingSession,
  shadowingReducer,
  type ShadowingAction,
  type ShadowingPhase,
  type ShadowingSession,
  type ShadowingState,
} from './shadowing';

export {
  FAVORITES_STORAGE_KEY,
  createFavoritesRepository,
  type FavoritesRepository,
  type FavoritesRepositoryOptions,
} from './favoritesRepository';

export {
  SENTENCE_FAVORITES_STORAGE_KEY,
  createSentenceFavoritesRepository,
  type SentenceFavoritesRepository,
  type SentenceFavoritesRepositoryOptions,
} from './sentenceFavoritesRepository';

export {
  HISTORY_STORAGE_KEY,
  createHistoryRepository,
  type HistoryRepository,
  type HistoryRepositoryOptions,
} from './historyRepository';

export {
  VOCABULARY_STORAGE_KEY,
  createVocabularyRepository,
  type AddBookInput,
  type VocabularyRepository,
  type VocabularyRepositoryOptions,
} from './vocabularyRepository';

export {
  BOOKS_STORAGE_KEY,
  booksChanged,
  mergeWordBooks,
  normalizeBookId,
  normalizeBookName,
  normalizeWordBookList,
  resolveBookId,
} from './wordBooks';

export {
  createLearningRepositories,
  type LearningRepositories,
  type LearningRepositoryOptions,
  type LearningStorageKeys,
  type LegacyImportSummary,
  type LegacyLearningSnapshot,
} from './repositories';

export {
  DICTIONARY_API_BASE,
  DICTIONARY_TIMEOUT_MS,
  WORD_CACHE_PREFIX,
  WORD_CACHE_TTL_MS,
  cleanMeaning,
  createWordLookup,
  isEnglishWordToken,
  parseDictionaryPhonetics,
  wordCacheKey,
  type DictionaryPhonetic,
  type LookupWordOptions,
  type WordLookup,
  type WordLookupDeps,
  type WordLookupResult,
  type WordTranslatePort,
} from './wordLookup';

export {
  WORD_AI_CACHE_PREFIX,
  WORD_AI_CACHE_TTL_MS,
  buildWordDetailSystemPrompt,
  buildWordDetailUserPrompt,
  createWordDetail,
  wordAiCacheKey,
  type WordDetail,
  type WordDetailCompletePort,
  type WordDetailDeps,
  type WordDetailOptions,
  type WordDetailResult,
} from './wordDetail';

export type { DictionarySense } from '../dictionary';
