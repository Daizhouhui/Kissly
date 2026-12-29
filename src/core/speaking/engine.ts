import { AppError, err, ok, toAppError, type Result } from '../foundation/result';
import type { Clock, TimerHandle } from '../foundation/clock';
import {
  asrUnavailableError,
  ASR_INVALID_RESULT_CODE,
  ASR_TIMEOUT_CODE,
  isAsrAdapter,
} from './asrAdapter';
import { evaluateTranscript } from './scoring';
import type {
  AsrAdapter,
  AsrCancelSignal,
  AsrTranscript,
  AggregatedSpeakingScore,
  EvaluationInput,
  SentenceEvaluation,
  SpeakingEngineDeps,
} from './types';

/** Evaluate one reference/transcript pair; timestamp comes from the injected clock. */
export function evaluateSentence(
  input: EvaluationInput,
  deps: SpeakingEngineDeps,
): SentenceEvaluation {
  const score = evaluateTranscript(input);
  return {
    reference: input.reference,
    transcript: input.transcript,
    score,
    evaluatedAt: deps.clock.now(),
  };
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Aggregate several samples (multiple sentences or repeated takes of the same
 * sentence). Fluency and wpm are averaged only over samples that have timing
 * evidence; a sample without evidence does not drag the average to zero.
 */
export function evaluateUtterances(
  inputs: EvaluationInput[],
  _deps: SpeakingEngineDeps,
): AggregatedSpeakingScore {
  const samples = inputs.length;
  if (samples === 0) {
    return {
      samples: 0,
      overall: null,
      dimensions: { completeness: 0, accuracy: 0, fluency: null },
      averageWpm: null,
    };
  }

  const scores = inputs.map((input) => evaluateTranscript(input));
  const fluencyValues = scores
    .map((score) => score.dimensions.fluency)
    .filter((value): value is number => value !== null);
  const wpmValues = scores
    .map((score) => score.wpm)
    .filter((value): value is number => value !== null);

  return {
    samples,
    overall: mean(scores.map((score) => score.overall)),
    dimensions: {
      completeness: mean(scores.map((score) => score.dimensions.completeness)),
      accuracy: mean(scores.map((score) => score.dimensions.accuracy)),
      fluency: fluencyValues.length === 0 ? null : mean(fluencyValues),
    },
    averageWpm: wpmValues.length === 0 ? null : mean(wpmValues),
  };
}

export type TranscribeOptions = {
  signal?: AsrCancelSignal;
  /** Recognition deadline in milliseconds; omitted or non-positive means no deadline. */
  timeoutMs?: number;
};

function isResultLike(value: unknown): value is Result<AsrTranscript> {
  return typeof value === 'object' && value !== null && 'ok' in value;
}

/**
 * Invoke the adapter with an optional injected-clock deadline. The underlying
 * adapter promise is not cancelled; once the deadline fires the runner stops
 * waiting and reports the timeout error. The timer is cleared only after the
 * race settles (mirrors `foundation/http.ts` requestOnce), so a real clock
 * keeps the deadline armed until the adapter or the timeout wins.
 */
async function transcribeWithDeadline(
  adapter: AsrAdapter,
  audioUri: string,
  options: TranscribeOptions,
  clock: Clock,
): Promise<Result<AsrTranscript>> {
  const timeoutMs = options.timeoutMs;
  if (timeoutMs === undefined || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return adapter.transcribe(audioUri, { signal: options.signal });
  }

  let timerHandle: TimerHandle | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timerHandle = clock.setTimeout(() => {
      reject(
        new AppError('unknown', 'ASR recognition timed out', {
          code: ASR_TIMEOUT_CODE,
          retryable: false,
          details: { timeoutMs },
        }),
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([adapter.transcribe(audioUri, { signal: options.signal }), deadline]);
  } finally {
    if (timerHandle !== undefined) clock.clearTimeout(timerHandle);
  }
}

/**
 * Adapter-bound evaluation: run the local ASR adapter, then score its
 * transcript. Adapter failures, rejected promises, malformed adapters and
 * deadline overruns surface as a single structured `AppError`; cancellation is
 * preserved through the cancelled error kind. A missing or malformed adapter
 * never reaches the scorer, so no fabricated score is produced.
 */
export async function transcribeAndEvaluate(
  adapter: AsrAdapter,
  audioUri: string,
  options: TranscribeOptions,
  input: EvaluationInput,
  deps: SpeakingEngineDeps,
): Promise<Result<SentenceEvaluation>> {
  if (!isAsrAdapter(adapter)) {
    return err(asrUnavailableError());
  }

  let transcribed: Result<AsrTranscript>;
  try {
    transcribed = await transcribeWithDeadline(adapter, audioUri, options, deps.clock);
  } catch (error) {
    return err(toAppError(error, 'unknown'));
  }
  if (!isResultLike(transcribed)) {
    return err(
      AppError.unknown('ASR adapter returned an invalid result', {
        code: ASR_INVALID_RESULT_CODE,
      }),
    );
  }
  if (!transcribed.ok) return err(transcribed.error);

  const transcript =
    typeof transcribed.value.transcript === 'string' ? transcribed.value.transcript : '';
  const words = Array.isArray(transcribed.value.words) ? transcribed.value.words : [];
  const merged: EvaluationInput = {
    reference: input.reference,
    transcript,
    timing: { ...input.timing, words },
  };
  return ok(evaluateSentence(merged, deps));
}
