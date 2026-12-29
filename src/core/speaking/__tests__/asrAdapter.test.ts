import { AppError, err } from '../../foundation/result';
import {
  ASR_ADAPTER_UNAVAILABLE_CODE,
  ASR_TIMEOUT_CODE,
  createFakeAsrAdapter,
  createManualCancelSignal,
  createMemoryAsrAdapter,
  createUnavailableAsrAdapter,
  isAsrAdapter,
} from '../asrAdapter';

describe('speaking/asrAdapter', () => {
  it('shifts queued entries in call order', async () => {
    const adapter = createMemoryAsrAdapter('memory', [
      { transcript: 'first', words: [] },
      { transcript: 'second', words: [] },
    ]);
    const first = await adapter.transcribe('file://a');
    const second = await adapter.transcribe('file://b');
    expect(first.ok && first.value.transcript).toBe('first');
    expect(second.ok && second.value.transcript).toBe('second');
  });

  it('wraps a bare transcript and passes a Result entry through unchanged', async () => {
    const adapter = createMemoryAsrAdapter('memory', [
      { transcript: 'bare', words: [] },
      err(AppError.cancelled('stop')),
    ]);
    const bare = await adapter.transcribe('file://a');
    expect(bare.ok).toBe(true);
    const passed = await adapter.transcribe('file://b');
    expect(passed.ok).toBe(false);
    if (!passed.ok) expect(passed.error.kind).toBe('cancelled');
  });

  it('returns a wiring error when the queue is empty', async () => {
    const adapter = createMemoryAsrAdapter('memory', []);
    const result = await adapter.transcribe('file://a');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('asr-queue-empty');
  });

  it('returns a cancelled result when the signal was aborted beforehand', async () => {
    const signal = createManualCancelSignal();
    signal.abort();
    const adapter = createMemoryAsrAdapter('memory', [{ transcript: 'x', words: [] }]);
    const result = await adapter.transcribe('file://a', { signal });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('cancelled');
  });

  it('resolves the fake canned transcript or error', async () => {
    const okAdapter = createFakeAsrAdapter('fake', {
      transcript: { transcript: 'hello', words: [] },
    });
    const okResult = await okAdapter.transcribe('file://a');
    expect(okResult.ok && okResult.value.transcript).toBe('hello');

    const failAdapter = createFakeAsrAdapter('fake', {
      error: AppError.unknown('engine unavailable'),
    });
    const failResult = await failAdapter.transcribe('file://a');
    expect(failResult.ok).toBe(false);
  });

  it('defaults the fake transcript to an empty utterance', async () => {
    const adapter = createFakeAsrAdapter('fake', {});
    const result = await adapter.transcribe('file://a');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.transcript).toBe('');
  });

  it('manual cancel signal tracks state and notifies listeners until removed', () => {
    const signal = createManualCancelSignal();
    let calls = 0;
    const listener = () => {
      calls += 1;
    };
    signal.addEventListener('abort', listener);
    expect(signal.aborted).toBe(false);
    signal.abort();
    expect(signal.aborted).toBe(true);
    expect(calls).toBe(1);

    signal.removeEventListener('abort', listener);
    signal.abort();
    expect(calls).toBe(1);
  });

  it('exposes the adapter id', () => {
    expect(createMemoryAsrAdapter('memory', []).id).toBe('memory');
    expect(createFakeAsrAdapter('fake', {}).id).toBe('fake');
  });

  it('exposes the stable unavailable and timeout error codes', () => {
    expect(ASR_ADAPTER_UNAVAILABLE_CODE).toBe('asr-adapter-unavailable');
    expect(ASR_TIMEOUT_CODE).toBe('asr-timeout');
  });

  it('accepts a real adapter and rejects malformed values in the type guard', () => {
    expect(isAsrAdapter(createFakeAsrAdapter('fake', {}))).toBe(true);
    expect(isAsrAdapter(createMemoryAsrAdapter('memory', []))).toBe(true);
    expect(isAsrAdapter(null)).toBe(false);
    expect(isAsrAdapter(undefined)).toBe(false);
    expect(isAsrAdapter({})).toBe(false);
    expect(isAsrAdapter('adapter')).toBe(false);
    expect(isAsrAdapter(123)).toBe(false);
  });

  it('returns a structured unavailable error from the stub adapter', async () => {
    const adapter = createUnavailableAsrAdapter('stub');
    expect(adapter.id).toBe('stub');
    const result = await adapter.transcribe('file://a');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('unknown');
      expect(result.error.code).toBe(ASR_ADAPTER_UNAVAILABLE_CODE);
      expect(result.error.retryable).toBe(false);
    }
  });

  it('lets a pre-aborted signal win over the unavailable error', async () => {
    const signal = createManualCancelSignal();
    signal.abort();
    const adapter = createUnavailableAsrAdapter();
    const result = await adapter.transcribe('file://a', { signal });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('cancelled');
  });
});
