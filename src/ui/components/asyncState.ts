import { AppError, type Result } from '@/src/core/foundation';

export type AsyncState<T> =
  | { status: 'loading' }
  | { status: 'error'; error: AppError; retry?: () => void; value?: T }
  | { status: 'data'; value: T; refreshing?: boolean };

export function toAsyncState<T>(result: Result<T>, loading = false): AsyncState<T> {
  if (loading) return { status: 'loading' };
  return result.ok
    ? { status: 'data', value: result.value }
    : { status: 'error', error: result.error };
}
