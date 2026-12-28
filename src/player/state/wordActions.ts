import { AppError, err, type Logger, type Result } from '../../core/foundation';
import { VOCABULARY_LIMIT, type WordLookupResult } from '../../core/learning';
import type { PlayerPlatform, VocabularyToggleResult, VocabularyWordInput } from './platform';
import type { PlayerEvent } from './types';
import type { VocabularyStore } from './vocabulary';

export type WordActions = {
  lookupWord(
    rawWord: string,
    sentence: string,
    targetLang: string,
  ): Promise<Result<WordLookupResult, AppError>>;
  toggleVocabularyWord(
    input: VocabularyWordInput,
  ): Promise<Result<VocabularyToggleResult, AppError>>;
};

export type WordActionsDeps = {
  platform: PlayerPlatform;
  vocabularyStore: VocabularyStore;
  dispatch: (event: PlayerEvent) => void;
  isDisposed: () => boolean;
  logger: Logger;
};

export function createWordActions(deps: WordActionsDeps): WordActions {
  return {
    async lookupWord(rawWord, sentence, targetLang) {
      try {
        return await deps.platform.lookupWord(rawWord, sentence, targetLang);
      } catch (error) {
        deps.logger.warn('word lookup failed', { word: rawWord }, error);
        return err(AppError.network('Word lookup failed', { code: 'WORD_LOOKUP_FAILED' }));
      }
    },
    async toggleVocabularyWord(input) {
      try {
        const result = await deps.platform.toggleVocabularyWord(input);
        if (!result.ok) {
          deps.dispatch({ type: 'notice', tone: 'error', key: 'notices.wordSaveFailed' });
          return result;
        }
        if (result.value === 'limit') {
          deps.dispatch({
            type: 'notice',
            tone: 'error',
            key: 'notices.wordLimit',
            vars: { limit: VOCABULARY_LIMIT },
          });
          return result;
        }
        deps.dispatch({
          type: 'notice',
          tone: 'success',
          key: result.value === 'added' ? 'notices.wordSaved' : 'notices.wordRemoved',
        });
        try {
          const words = await deps.platform.loadVocabularyWords();
          if (!deps.isDisposed()) deps.vocabularyStore.set(words);
        } catch (error) {
          deps.logger.warn('vocabulary refresh failed', undefined, error);
        }
        return result;
      } catch (error) {
        deps.logger.warn('vocabulary toggle failed', { word: input.word }, error);
        deps.dispatch({ type: 'notice', tone: 'error', key: 'notices.wordSaveFailed' });
        return err(AppError.storage('Vocabulary update failed', { code: 'VOCABULARY_FAILED' }));
      }
    },
  };
}
