import {
  AppError,
  describeCauseChain,
  err,
  flatMapResult,
  isAppError,
  isCancelledError,
  kindOf,
  mapResult,
  ok,
  toAppError,
  tryCatch,
  unwrapOr,
} from '../../src/core/foundation/result';

describe('foundation/result', () => {
  it('creates AppError kinds with defaults and cause chains', () => {
    const root = new Error('socket closed');
    const error = AppError.network('offline', { cause: root, code: 'ECONN' });
    expect(error.kind).toBe('network');
    expect(error.message).toBe('offline');
    expect(error.code).toBe('ECONN');
    expect(error.retryable).toBe(true);
    expect(error.cause).toBe(root);
    expect(AppError.parse().kind).toBe('parse');
    expect(AppError.storage().retryable).toBe(false);
    expect(AppError.auth().message).toBe('Authentication failed');
    expect(AppError.cancelled().kind).toBe('cancelled');
    expect(AppError.unknown().kind).toBe('unknown');
    expect(new AppError('storage')).toBeInstanceOf(Error);
    expect(error.withCause('another').cause).toBe('another');
  });

  it('wraps unknown values and preserves existing AppError', () => {
    const existing = AppError.auth('nope');
    expect(toAppError(existing)).toBe(existing);
    expect(isAppError(existing)).toBe(true);
    expect(isAppError(new Error('x'))).toBe(false);
    expect(toAppError(new SyntaxError('bad json')).kind).toBe('parse');
    expect(toAppError({ code: 'ETIMEDOUT', message: 'slow' }).kind).toBe('network');
    expect(toAppError(new Error('boom')).message).toBe('boom');
    expect(toAppError('string error').message).toBe('string error');
    expect(kindOf({ name: 'AbortError' })).toBe('cancelled');
    expect(kindOf({ code: 'ETIMEDOUT' })).toBe('network');
    expect(kindOf(null)).toBe('unknown');
    expect(isCancelledError({ name: 'AbortError' })).toBe(true);
  });

  it('handles Result helpers', async () => {
    const success = ok(2);
    expect(success).toEqual({ ok: true, value: 2 });
    expect(err(AppError.parse('bad')).ok).toBe(false);
    expect(mapResult(success, (value) => value * 2)).toEqual({ ok: true, value: 4 });
    const failure = err(AppError.parse('bad'));
    expect(mapResult(failure, (value: number) => value * 2)).toBe(failure);
    expect(flatMapResult(success, (value) => ok(value + 1))).toEqual({ ok: true, value: 3 });
    expect(unwrapOr(failure, 9)).toBe(9);
    expect(unwrapOr(success, 9)).toBe(2);

    await expect(tryCatch(() => 5)).resolves.toEqual({ ok: true, value: 5 });
    const failed = await tryCatch(() => {
      throw new Error('failed');
    }, 'storage');
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.kind).toBe('storage');
  });

  it('describes cause chains with a depth limit', () => {
    const inner = new Error('inner');
    const outer = AppError.network('outer', { cause: inner });
    const chain = describeCauseChain(outer, 3);
    expect(chain.length).toBe(2);
    expect(chain[0]).toContain('AppError: outer');
    expect(chain[1]).toContain('Error: inner');
    expect(describeCauseChain('plain')).toEqual(['plain']);
    expect(describeCauseChain(undefined)).toEqual([]);
  });
});
