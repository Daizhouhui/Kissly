import { AppError, createManualClock } from '../../foundation';
import {
  batchSizeForProvider,
  isAiProvider,
  normalizeRequestTimeoutMs,
  resolveRequestTimeoutMs,
  BATCH_SIZE_AI_BACKGROUND,
  BATCH_SIZE_AI_FOREGROUND,
  BATCH_SIZE_FREE_BACKGROUND,
  BATCH_SIZE_FREE_FOREGROUND,
} from '../constants';
import {
  httpStatusError,
  isCancelledError,
  isRetryableBatchError,
  isTimeoutError,
  errorRetryAfterMs,
  errorStatus,
  statusErrorKind,
  toTranslationError,
} from '../errors';
import { createFallbackNotices, planProviderAttempts } from '../health';

describe('translation engine health planning', () => {
  it('waits for the earliest recovery when every candidate is cooling', () => {
    const plan = planProviderAttempts(['microsoft', 'google', 'deepseek'], {
      isCooling: () => true,
      cooldownRemainingMs: (provider) =>
        provider === 'microsoft' ? 5000 : provider === 'google' ? 1800 : 900,
    });
    expect(plan.waitMs).toBe(900);
    expect(
      plan.attempts.map((item) => [item.provider, item.cooling, item.cooldownRemainingMs]),
    ).toEqual([
      ['microsoft', true, 5000],
      ['google', true, 1800],
      ['deepseek', true, 900],
    ]);
  });

  it('does not wait when a candidate is ready and marks cooling ones', () => {
    const plan = planProviderAttempts(['microsoft', 'google', 'deepseek'], {
      isCooling: (provider) => provider !== 'google',
      cooldownRemainingMs: (provider) =>
        provider === 'microsoft' ? 5000 : provider === 'deepseek' ? 900 : 0,
    });
    expect(plan.waitMs).toBe(0);
    expect(plan.attempts.map((item) => [item.provider, item.cooling])).toEqual([
      ['microsoft', true],
      ['google', false],
      ['deepseek', true],
    ]);
  });

  it('handles empty lists and negative remaining time safely', () => {
    expect(planProviderAttempts([])).toEqual({ attempts: [], waitMs: 0 });
    const plan = planProviderAttempts(['openai', 'system'], {
      isCooling: () => true,
      cooldownRemainingMs: (provider) => (provider === 'openai' ? -100 : 0),
    });
    expect(plan.waitMs).toBe(0);
    expect(plan.attempts[0].cooldownRemainingMs).toBe(0);
  });

  it('records, consumes once and expires fallback notices', () => {
    const clock = createManualClock(1000);
    const notices = createFallbackNotices({ clock, maxAgeMs: 500 });
    notices.record('google', 'google2', 'cooling');
    expect(notices.consume(1200)).toEqual({
      from: 'google',
      to: 'google2',
      reason: 'cooling',
      at: 1000,
    });
    expect(notices.consume(1200)).toBeNull();
    notices.record('google', 'google', 'failed');
    expect(notices.consume(1300)).toBeNull();
    notices.record('google', 'microsoft', 'failed', 2000);
    expect(notices.consume(2600)).toBeNull();
    notices.record('google', 'microsoft', 'failed', 3000);
    notices.reset();
    expect(notices.consume(3000)).toBeNull();
  });
});

describe('translation constants and error helpers', () => {
  it('chooses batch sizes by provider family', () => {
    for (const provider of ['google', 'google2', 'microsoft', 'system'] as const) {
      expect(batchSizeForProvider(provider, false)).toBe(BATCH_SIZE_FREE_FOREGROUND);
      expect(batchSizeForProvider(provider, true)).toBe(BATCH_SIZE_FREE_BACKGROUND);
    }
    for (const provider of ['deepseek', 'siliconflow', 'openrouter', 'openai'] as const) {
      expect(batchSizeForProvider(provider, false)).toBe(BATCH_SIZE_AI_FOREGROUND);
      expect(batchSizeForProvider(provider, true)).toBe(BATCH_SIZE_AI_BACKGROUND);
      expect(isAiProvider(provider)).toBe(true);
    }
    expect(batchSizeForProvider('auto', false)).toBe(6);
    expect(batchSizeForProvider('auto', true)).toBe(12);
    expect(isAiProvider('google')).toBe(false);
  });

  it('clamps request timeouts to the shared bounds', () => {
    expect(normalizeRequestTimeoutMs(Number.NaN)).toBe(20000);
    expect(normalizeRequestTimeoutMs(-1)).toBe(5000);
    expect(normalizeRequestTimeoutMs(15000)).toBe(15000);
    expect(normalizeRequestTimeoutMs(999999)).toBe(120000);
    expect(normalizeRequestTimeoutMs(12345.6)).toBe(12346);
    expect(resolveRequestTimeoutMs({})).toBe(20000);
    expect(resolveRequestTimeoutMs({ requestTimeoutMs: 5000 })).toBe(5000);
  });

  it('maps HTTP statuses to AppError kinds and retryability', () => {
    expect(statusErrorKind(401)).toBe('auth');
    expect(statusErrorKind(403)).toBe('auth');
    expect(statusErrorKind(429)).toBe('network');
    expect(statusErrorKind(503)).toBe('network');
    expect(statusErrorKind(400)).toBe('unknown');
    const error = httpStatusError('Google', 429, 'slow down');
    expect(error.kind).toBe('network');
    expect(error.code).toBe('HTTP_429');
    expect(error.retryable).toBe(true);
    expect(errorStatus(error)).toBe(429);
    expect(errorStatus({ status: 500 })).toBe(500);
    expect(errorStatus(new Error('x'))).toBeUndefined();
    expect(errorRetryAfterMs(error)).toBeUndefined();
    expect(errorRetryAfterMs({ retryAfterMs: 123 })).toBe(123);
    const withDetails = new AppError('network', 'x', { details: { retryAfterMs: 77 } });
    expect(errorRetryAfterMs(withDetails)).toBe(77);
  });

  it('classifies timeout, retryable and cancelled errors', () => {
    expect(isTimeoutError(AppError.network('t', { code: 'ETIMEDOUT' }))).toBe(true);
    expect(isTimeoutError(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe(true);
    expect(isTimeoutError(new Error('request timed out'))).toBe(true);
    expect(isTimeoutError(AppError.cancelled('stopped'))).toBe(false);
    expect(isRetryableBatchError(AppError.network('t', { code: 'ETIMEDOUT' }))).toBe(false);
    expect(isRetryableBatchError(httpStatusError('x', 500))).toBe(true);
    expect(isRetryableBatchError(httpStatusError('x', 429))).toBe(true);
    expect(isRetryableBatchError(httpStatusError('x', 400))).toBe(false);
    expect(isRetryableBatchError(new Error('network down'))).toBe(true);
    expect(isCancelledError(AppError.cancelled('x'))).toBe(true);
    expect(isCancelledError(new Error('x'))).toBe(false);
    expect(toTranslationError('boom').kind).toBe('unknown');
    expect(toTranslationError(AppError.parse('bad')).kind).toBe('parse');
  });
});
