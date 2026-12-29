import { AppError, err, ok, type Result } from '../foundation/result';
import type { AsrAdapter, AsrCancelSignal, AsrOptions, AsrTranscript } from './types';

/**
 * Test doubles for the ASR seam. Stage 1 deliberately ships no native module,
 * no model file and no network call; production adapters (whisper.cpp / Vosk /
 * on-device recognizer) will implement `AsrAdapter` behind this same seam.
 */

/** Stable error code: the runner received no usable adapter on this platform. */
export const ASR_ADAPTER_UNAVAILABLE_CODE = 'asr-adapter-unavailable';
/** Stable error code: the adapter did not settle before the recognition deadline. */
export const ASR_TIMEOUT_CODE = 'asr-timeout';
/** Stable error code: the adapter resolved a non-Result value instead of a contract result. */
export const ASR_INVALID_RESULT_CODE = 'asr-invalid-result';

export type MemoryAsrEntry = Result<AsrTranscript> | AsrTranscript;

function isResultEntry(value: MemoryAsrEntry): value is Result<AsrTranscript> {
  return typeof value === 'object' && value !== null && 'ok' in value;
}

function cancelledResult(): Result<AsrTranscript> {
  return err(AppError.cancelled('ASR cancelled'));
}

/** Structured error for the "no recognizer wired on this platform" degradation path. */
export function asrUnavailableError(details?: Record<string, unknown>): AppError {
  return AppError.unknown('ASR adapter is not available on this platform', {
    code: ASR_ADAPTER_UNAVAILABLE_CODE,
    retryable: false,
    details: { reason: 'not-wired', ...details },
  });
}

/** Type guard: true when the value implements the callable ASR adapter seam. */
export function isAsrAdapter(value: unknown): value is AsrAdapter {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { transcribe?: unknown }).transcribe === 'function'
  );
}

/**
 * In-memory queue adapter: each call shifts the next queued entry. A bare
 * transcript is wrapped in `ok(...)`; a `Result` entry passes through. An
 * empty queue returns an unknown error so callers can detect a wiring bug.
 */
export function createMemoryAsrAdapter(id: string, queue: MemoryAsrEntry[]): AsrAdapter {
  const items = [...queue];
  return {
    id,
    async transcribe(_audioUri: string, options?: AsrOptions): Promise<Result<AsrTranscript>> {
      if (options?.signal?.aborted) return cancelledResult();
      const next = items.shift();
      if (next === undefined) {
        return err(AppError.unknown('No queued ASR result', { code: 'asr-queue-empty' }));
      }
      return isResultEntry(next) ? next : ok(next);
    },
  };
}

export type FakeAsrBehavior = {
  transcript?: AsrTranscript;
  error?: AppError;
};

/** Resolved-on-demand adapter for deterministic tests; returns the canned entry. */
export function createFakeAsrAdapter(id: string, behavior: FakeAsrBehavior): AsrAdapter {
  return {
    id,
    async transcribe(_audioUri: string, options?: AsrOptions): Promise<Result<AsrTranscript>> {
      if (options?.signal?.aborted) return cancelledResult();
      if (behavior.error) return err(behavior.error);
      return ok(behavior.transcript ?? { transcript: '', words: [] });
    },
  };
}

/**
 * Stand-in adapter for platforms that have no real recognizer wired yet. Every
 * call settles on the structured `asr-adapter-unavailable` error instead of
 * crashing or fabricating a transcript, so callers degrade gracefully. A
 * pre-aborted signal still surfaces as `cancelled`.
 */
export function createUnavailableAsrAdapter(id = 'asr-unavailable'): AsrAdapter {
  return {
    id,
    async transcribe(_audioUri: string, options?: AsrOptions): Promise<Result<AsrTranscript>> {
      if (options?.signal?.aborted) return cancelledResult();
      return err(asrUnavailableError());
    },
  };
}

/**
 * Minimal AbortSignal-like used by tests that need to abort after setup.
 * Mirrors the subset of AbortSignal the adapter contract consumes.
 */
export function createManualCancelSignal(): AsrCancelSignal & { abort(): void } {
  let aborted = false;
  const listeners = new Set<() => void>();
  return {
    get aborted() {
      return aborted;
    },
    addEventListener(_type: 'abort', listener: () => void) {
      listeners.add(listener);
    },
    removeEventListener(_type: 'abort', listener: () => void) {
      listeners.delete(listener);
    },
    abort() {
      aborted = true;
      listeners.forEach((listener) => listener());
    },
  };
}
