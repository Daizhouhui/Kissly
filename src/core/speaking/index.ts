export { normalizeText, normalizeTokens } from './normalize';
export { alignTokens, levenshtein } from './alignment';
export { evaluateTranscript } from './scoring';
export {
  evaluateSentence,
  evaluateUtterances,
  transcribeAndEvaluate,
  type TranscribeOptions,
} from './engine';
export {
  createFakeAsrAdapter,
  createManualCancelSignal,
  createMemoryAsrAdapter,
  createUnavailableAsrAdapter,
  asrUnavailableError,
  isAsrAdapter,
  ASR_ADAPTER_UNAVAILABLE_CODE,
  ASR_INVALID_RESULT_CODE,
  ASR_TIMEOUT_CODE,
  type FakeAsrBehavior,
  type MemoryAsrEntry,
} from './asrAdapter';

export type {
  AlignedWord,
  AsrAdapter,
  AsrCancelSignal,
  AsrOptions,
  AsrTranscript,
  AsrWordTiming,
  AggregatedSpeakingScore,
  EvaluationInput,
  FluencyReason,
  Score01,
  SentenceEvaluation,
  SpeakingCounts,
  SpeakingDimensions,
  SpeakingEngineDeps,
  SpeakingScore,
  SpeakingTiming,
  WordStatus,
} from './types';
