import { createManualClock, type Clock } from '../../foundation/clock';
import { AppError, err, type Result } from '../../foundation/result';
import {
  ASR_INVALID_RESULT_CODE,
  ASR_TIMEOUT_CODE,
  createFakeAsrAdapter,
  createManualCancelSignal,
  createMemoryAsrAdapter,
  createUnavailableAsrAdapter,
} from '../asrAdapter';
import { evaluateSentence, evaluateUtterances, transcribeAndEvaluate } from '../engine';
import type { AsrAdapter, AsrTranscript, EvaluationInput } from '../types';

const PERFECT: EvaluationInput = { reference: 'I am happy', transcript: 'I am happy' };

/**
 * Deterministic test clock: timers fire synchronously and are tracked so the
 * runner can assert the deadline timer is always cleaned up.
 */
function createTrackingImmediateClock() {
  const scheduled: Array<{ cleared: boolean }> = [];
  const clock: Clock = {
    now: () => 0,
    setTimeout: (callback) => {
      const handle = { cleared: false };
      scheduled.push(handle);
      callback();
      return handle;
    },
    clearTimeout: (handle) => {
      const h = handle as { cleared: boolean } | undefined;
      if (h) h.cleared = true;
    },
  };
  return { clock, pending: () => scheduled.filter((h) => !h.cleared).length };
}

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

  it('degrades gracefully when the adapter is missing', async () => {
    const clock = createManualClock();
    const result = await transcribeAndEvaluate(
      null as unknown as AsrAdapter,
      'file://recording.m4a',
      {},
      PERFECT,
      { clock },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('asr-adapter-unavailable');
  });

  it('degrades gracefully when the adapter has no transcribe method', async () => {
    const clock = createManualClock();
    const malformed = { id: 'broken' } as unknown as AsrAdapter;
    const result = await transcribeAndEvaluate(malformed, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('asr-adapter-unavailable');
  });

  it('surfaces the unavailable stub error through the runner without scoring', async () => {
    const clock = createManualClock();
    const adapter = createUnavailableAsrAdapter();
    const result = await transcribeAndEvaluate(adapter, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('asr-adapter-unavailable');
  });

  it('scores an empty transcript without crashing or fabricating a score', async () => {
    const clock = createManualClock();
    const adapter = createFakeAsrAdapter('fake', { transcript: { transcript: '', words: [] } });
    const result = await transcribeAndEvaluate(adapter, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.transcript).toBe('');
      expect(result.value.score.dimensions.completeness).toBe(0);
      expect(result.value.score.dimensions.accuracy).toBe(0);
      expect(result.value.score.overall).toBe(0);
      expect(result.value.score.dimensions.fluency).toBeNull();
      expect(result.value.score.wpm).toBeNull();
    }
  });

  it('treats a whitespace-only transcript as an empty utterance', async () => {
    const clock = createManualClock();
    const adapter = createFakeAsrAdapter('fake', {
      transcript: { transcript: '   ', words: [] },
    });
    const result = await transcribeAndEvaluate(adapter, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.score.dimensions.completeness).toBe(0);
      expect(result.value.score.overall).toBe(0);
    }
  });

  it('does not crash when a successful result omits the words array', async () => {
    const clock = createManualClock();
    const adapter = createFakeAsrAdapter('fake', {
      transcript: {
        transcript: 'I am happy',
        words: undefined as unknown as AsrTranscript['words'],
      },
    });
    const result = await transcribeAndEvaluate(adapter, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.score.dimensions.fluency).toBeNull();
  });

  it('reports an invalid non-Result adapter resolution as a structured error', async () => {
    const clock = createManualClock();
    const bare: AsrAdapter = {
      id: 'bare',
      transcribe: async () =>
        ({ transcript: 'I am happy', words: [] }) as unknown as Result<AsrTranscript>,
    };
    const result = await transcribeAndEvaluate(bare, 'file://recording.m4a', {}, PERFECT, {
      clock,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe(ASR_INVALID_RESULT_CODE);
  });

  it('returns a timeout error when the adapter does not settle in time', async () => {
    const { clock, pending } = createTrackingImmediateClock();
    const pendingAdapter: AsrAdapter = {
      id: 'pending',
      transcribe: () => new Promise<Result<AsrTranscript>>(() => {}),
    };
    const result = await transcribeAndEvaluate(
      pendingAdapter,
      'file://recording.m4a',
      { timeoutMs: 500 },
      PERFECT,
      { clock },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(ASR_TIMEOUT_CODE);
      expect(result.error.details?.timeoutMs).toBe(500);
    }
    expect(pending()).toBe(0);
  });

  it('does not schedule a timer when no deadline is set', async () => {
    const { clock, pending } = createTrackingImmediateClock();
    const adapter = createFakeAsrAdapter('fake', {
      transcript: { transcript: 'I am happy', words: [] },
    });
    await transcribeAndEvaluate(adapter, 'file://recording.m4a', {}, PERFECT, { clock });
    expect(pending()).toBe(0);
  });

  it('does not schedule a timer for a non-positive or non-finite deadline', async () => {
    const { clock, pending } = createTrackingImmediateClock();
    const adapter = createFakeAsrAdapter('fake', {
      transcript: { transcript: 'I am happy', words: [] },
    });
    await transcribeAndEvaluate(
      adapter,
      'file://recording.m4a',
      { timeoutMs: 0 },
      PERFECT,
      { clock },
    );
    expect(pending()).toBe(0);
  });
});
