import type { Clock } from '../foundation/clock';
import type { Result } from '../foundation/result';

/** One transcribed word with timing in seconds (ASR adapter supplies these). */
export type AsrWordTiming = {
  text: string;
  start: number;
  end: number;
};

/** Normalized transcript produced by an ASR adapter implementation. */
export type AsrTranscript = {
  transcript: string;
  words: AsrWordTiming[];
  locale?: string;
  engine?: string;
};

/** Cancellation contract compatible with a browser / React Native AbortSignal. */
export interface AsrCancelSignal {
  readonly aborted: boolean;
  addEventListener(type: 'abort', listener: () => void): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

export type AsrOptions = {
  locale?: string;
  signal?: AsrCancelSignal;
};

/**
 * Local ASR boundary. Stage 1 ships no native module, no model file and no
 * network call; the interface only defines what a future Android / iOS local
 * ASR implementation (whisper.cpp / Vosk / on-device system recognizer) must
 * return. Adapters live behind this seam so the scoring core stays pure TS.
 */
export interface AsrAdapter {
  /** Stable adapter identifier, e.g. 'vosk-en' / 'whisper.cpp-en'. */
  readonly id: string;
  transcribe(audioUri: string, options?: AsrOptions): Promise<Result<AsrTranscript>>;
}

export type WordStatus = 'correct' | 'substituted' | 'missing' | 'inserted';

/** Per-token alignment between a reference token and a transcript token. */
export type AlignedWord = {
  status: WordStatus;
  /** Normalized reference token; absent for inserted transcript words. */
  reference?: string;
  /** Normalized transcript token; absent for missing reference words. */
  transcript?: string;
  referenceIndex?: number;
  transcriptIndex?: number;
  timing?: AsrWordTiming;
};

/** Score in the closed 0..1 interval. */
export type Score01 = number;

export type FluencyReason = 'ok' | 'no-duration';

export type SpeakingCounts = {
  reference: number;
  correct: number;
  substituted: number;
  missing: number;
  inserted: number;
};

export type SpeakingDimensions = {
  /** Fraction of reference words actually produced (missing only reduces it). */
  completeness: Score01;
  /** Fraction of reference words produced correctly. */
  accuracy: Score01;
  /** Null when the caller supplied no timing evidence; never fabricated. */
  fluency: Score01 | null;
};

export type SpeakingScore = {
  overall: Score01;
  dimensions: SpeakingDimensions;
  counts: SpeakingCounts;
  /** Word error rate: (S + D + I) / reference words; may exceed 1. */
  wer: number;
  /** Character error rate on normalized text; may exceed 1. */
  cer: number;
  aligned: AlignedWord[];
  fluencyReason: FluencyReason;
  /** Spoken words per minute, null when no duration evidence. */
  wpm: number | null;
};

/** Optional timing evidence the recording layer can hand to the scorer. */
export type SpeakingTiming = {
  durationSeconds?: number;
  pauses?: number;
  words?: AsrWordTiming[];
};

export type EvaluationInput = {
  reference: string;
  transcript: string;
  timing?: SpeakingTiming;
};

export type SentenceEvaluation = {
  reference: string;
  transcript: string;
  score: SpeakingScore;
  evaluatedAt: number;
};

export type AggregatedSpeakingScore = {
  samples: number;
  /** Mean composite; null when there are no samples. */
  overall: Score01 | null;
  dimensions: SpeakingDimensions;
  averageWpm: number | null;
};

export type SpeakingEngineDeps = {
  clock: Clock;
};
