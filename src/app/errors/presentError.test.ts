import { AppError } from '@/src/core/foundation';
import { presentError } from './presentError';

const translate = (key: string) => `t:${key}`;

describe('presentError', () => {
  it.each([
    ['network', AppError.network('x'), 'errors.network', true, false],
    ['parse', AppError.parse('x'), 'errors.parse', true, false],
    ['storage', AppError.storage('x'), 'errors.storage', true, false],
    ['auth', AppError.auth('x'), 'errors.auth', false, true],
    ['unknown', AppError.unknown('x'), 'errors.unknown', true, false],
  ] as const)('maps %s errors', (_kind, error, key, retryable, showSettings) => {
    const presented = presentError(error, translate);
    expect(presented.key).toBe(key);
    expect(presented.message).toBe(`t:${key}`);
    expect(presented.retryable).toBe(retryable);
    expect(presented.showSettings).toBe(showSettings);
  });

  it('hides cancelled errors', () => {
    const presented = presentError(AppError.cancelled('x'), translate);
    expect(presented.kind).toBe('cancelled');
    expect(presented.message).toBe('');
    expect(presented.retryable).toBe(false);
  });

  it('prefers a module messageKey when present', () => {
    const error = AppError.network('x', { details: { messageKey: 'errors.parse' } });
    const presented = presentError(error, translate);
    expect(presented.key).toBe('errors.parse');
    expect(presented.message).toBe('t:errors.parse');
  });

  it('normalizes unknown thrown values', () => {
    const presented = presentError(new Error('boom'), translate);
    expect(presented.kind).toBe('unknown');
    expect(presented.key).toBe('errors.unknown');
  });
});
