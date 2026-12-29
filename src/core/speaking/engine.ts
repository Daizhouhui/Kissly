import { err, ok, toAppError, type Result } from '../foundation/result';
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
};

/**
 * Adapter-bound evaluation: run the local ASR adapter, then score its
 * transcript. Adapter failures and rejected promises surface as a single
 * `AppError`; cancellation is preserved through the cancelled error kind.
 */
export async function transcribeAndEvaluate(
  adapter: AsrAdapter,
  audioUri: string,
  options: TranscribeOptions,
  input: EvaluationInput,
  deps: SpeakingEngineDeps,
): Promise<Result<SentenceEvaluation>> {
  let transcribed: Result<AsrTranscript>;
  try {
    transcribed = await adapter.transcribe(audioUri, { signal: options.signal });
  } catch (error) {
    return err(toAppError(error, 'unknown'));
  }
  if (!transcribed.ok) return err(transcribed.error);

  const merged: EvaluationInput = {
    reference: input.reference,
    transcript: transcribed.value.transcript,
    timing: { ...input.timing, words: transcribed.value.words },
  };
  return ok(evaluateSentence(merged, deps));
}
