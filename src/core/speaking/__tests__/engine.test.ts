import { createManualClock } from '../../foundation/clock';
import { AppError, err } from '../../foundation/result';
import {
  createFakeAsrAdapter,
  createManualCancelSignal,
  createMemoryAsrAdapter,
} from '../asrAdapter';
import { evaluateSentence, evaluateUtterances, transcribeAndEvaluate } from '../engine';
import type { AsrAdapter, EvaluationInput } from '../types';

const PERFECT: EvaluationInput = { reference: 'I am happy', transcript: 'I am happy' };

describe('speaking/engine', () => {
  it('stamps the evaluated timestamp from the injected clock', () => {
    const clock = createManualClock(1_700_000_000_000);
    const evaluation = evaluateSentence(PERFECT, { clock });
    expect(evaluation.evaluatedAt).toBe(1_700_000_000_000);
    expect(evaluation.score.overall).toBeCloseTo(1, 5);
  });

  it('aggregates a mean across several samples', () => {
    const clock = createManualClock();
    const incomplete: EvaluationInput = { reference: 'I am happy', transcript: 'I am' };
    const aggregated = evaluateUtterances([PERFECT, incomplete], { clock });
    expect(aggregated.samples).toBe(2);
    expect(aggregated.dimensions.accuracy).toBeCloseTo((1 + 2 / 3) / 2, 5);
    expect(aggregated.overall).toBeGreaterThan(0);
  });

  it('returns a null composite for an empty sample list', () => {
    const clock = createManualClock();
    const aggregated = evaluateUtterances([], { clock });
    expect(aggregated.samples).toBe(0);
    expect(aggregated.overall).toBeNull();
    expect(aggregated.dimensions.fluency).toBeNull();
    expect(aggregated.averageWpm).toBeNull();
  });

  it('averages fluency only over samples that have timing evidence', () => {
    const clock = createManualClock();
    const timed: EvaluationInput = {
      reference: 'I am happy',
      transcript: 'I am happy',
      timing: { durationSeconds: 3, pauses: 0 },
    };
    const aggregated = evaluateUtterances([timed, PERFECT], { clock });
    expect(aggregated.dimensions.fluency).not.toBeNull();
    expect(aggregated.averageWpm).not.toBeNull();
  });

  it('transcribes through the adapter and scores the returned transcript', async () => {
    const clock = createManualClock();
    const adapter = createMemoryAsrAdapter('test', [
      { transcript: 'I am happy', words: [{ text: 'i', start: 0, end: 1 }] },
    ]);
    const result = await transcribeAndEvaluate(adapter, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.transcript).toBe('I am happy');
      expect(result.value.score.dimensions.completeness).toBeCloseTo(1, 5);
    }
  });

  it('propagates an adapter failure as an AppError', async () => {
    const clock = createManualClock();
    const adapter = createFakeAsrAdapter('test', {
      error: AppError.unknown('boom', { code: 'asr-failed' }),
    });
    const result = await transcribeAndEvaluate(adapter, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('asr-failed');
  });

  it('preserves a cancelled adapter result', async () => {
    const clock = createManualClock();
    const signal = createManualCancelSignal();
    signal.abort();
    const adapter = createFakeAsrAdapter('test', {});
    const result = await transcribeAndEvaluate(
      adapter,
      'file://recording.m4a',
      { signal },
      PERFECT,
      {
        clock,
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('cancelled');
  });

  it('wraps a rejected adapter promise into an AppError', async () => {
    const clock = createManualClock();
    const throwing: AsrAdapter = {
      id: 'throwing',
      async transcribe() {
        throw new Error('native module missing');
      },
    };
    const result = await transcribeAndEvaluate(throwing, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('unknown');
  });

  it('passes a pre-queued error result through unchanged', async () => {
    const clock = createManualClock();
    const adapter = createMemoryAsrAdapter('test', [err(AppError.cancelled('user stopped'))]);
    const result = await transcribeAndEvaluate(adapter, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('cancelled');
  });
});
