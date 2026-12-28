import { AppError, toAppError, type AppErrorKind } from '../foundation';

export function statusErrorKind(status: number): AppErrorKind {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429 || status >= 500) return 'network';
  return 'unknown';
}

export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

export function httpStatusError(provider: string, status: number, detail?: string): AppError {
  const suffix = detail ? `: ${detail.slice(0, 160)}` : '';
  return new AppError(statusErrorKind(status), `${provider} HTTP ${status}${suffix}`, {
    code: `HTTP_${status}`,
    retryable: isRetryableStatus(status),
    details: { status },
  });
}

export function errorStatus(error: unknown): number | undefined {
  if (error instanceof AppError) {
    const status = error.details?.status;
    return typeof status === 'number' ? status : undefined;
  }
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

export function errorRetryAfterMs(error: unknown): number | undefined {
  if (error instanceof AppError) {
    const value = error.details?.retryAfterMs;
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  }
  const value = (error as { retryAfterMs?: unknown } | null)?.retryAfterMs;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function isTimeoutError(error: unknown): boolean {
  if (error instanceof AppError) {
    if (error.kind === 'cancelled') return false;
    if (error.code === 'ETIMEDOUT') return true;
  }
  const name = (error as { name?: unknown } | null)?.name;
  if (name === 'AbortError' || name === 'HttpTimeoutError' || name === 'TimeoutError') {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /timeout|timed out|aborted/i.test(message);
}

/**
 * A batch error worth one delayed retry at the session layer. Timeouts are
 * excluded because the AI layer already splits timed-out batches; 4xx errors
 * other than 429 are permanent for this attempt.
 */
export function isRetryableBatchError(error: unknown): boolean {
  if (isTimeoutError(error)) return false;
  const status = errorStatus(error);
  if (typeof status !== 'number') return true;
  return status === 429 || status >= 500;
}

export function isCancelledError(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'cancelled';
}

export function toTranslationError(
  error: unknown,
  fallbackKind: AppErrorKind = 'unknown',
): AppError {
  return toAppError(error, fallbackKind);
}
