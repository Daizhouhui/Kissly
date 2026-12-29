import { AppError, err, ok, type Result } from '../foundation/result';
import type { AsrAdapter, AsrCancelSignal, AsrOptions, AsrTranscript } from './types';

/**
 * Test doubles for the ASR seam. Stage 1 deliberately ships no native module,
 * no model file and no network call; production adapters (whisper.cpp / Vosk /
 * on-device recognizer) will implement `AsrAdapter` behind this same seam.
 */

export type MemoryAsrEntry = Result<AsrTranscript> | AsrTranscript;

function isResultEntry(value: MemoryAsrEntry): value is Result<AsrTranscript> {
  return typeof value === 'object' && value !== null && 'ok' in value;
}

function cancelledResult(): Result<AsrTranscript> {
  return err(AppError.cancelled('ASR cancelled'));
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
