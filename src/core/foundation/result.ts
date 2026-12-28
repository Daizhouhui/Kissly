export type AppErrorKind = 'network' | 'parse' | 'storage' | 'auth' | 'cancelled' | 'unknown';

export type AppErrorInit = {
  message?: string;
  code?: string;
  cause?: unknown;
  retryable?: boolean;
  details?: Record<string, unknown>;
};

const DEFAULT_MESSAGES: Record<AppErrorKind, string> = {
  network: 'Network request failed',
  parse: 'Failed to parse response',
  storage: 'Storage operation failed',
  auth: 'Authentication failed',
  cancelled: 'Operation cancelled',
  unknown: 'Unexpected error',
};

const RETRYABLE_BY_DEFAULT: Record<AppErrorKind, boolean> = {
  network: true,
  parse: false,
  storage: false,
  auth: false,
  cancelled: false,
  unknown: false,
};

export class AppError extends Error {
  readonly kind: AppErrorKind;
  readonly code?: string;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;
  override readonly cause?: unknown;

  constructor(kind: AppErrorKind, message?: string, init: AppErrorInit = {}) {
    super(message ?? init.message ?? DEFAULT_MESSAGES[kind]);
    this.name = 'AppError';
    this.kind = kind;
    this.code = init.code;
    this.retryable = init.retryable ?? RETRYABLE_BY_DEFAULT[kind];
    this.details = init.details;
    this.cause = init.cause;
  }

  static network(message?: string, init?: AppErrorInit): AppError {
    return new AppError('network', message, init);
  }

  static parse(message?: string, init?: AppErrorInit): AppError {
    return new AppError('parse', message, init);
  }

  static storage(message?: string, init?: AppErrorInit): AppError {
    return new AppError('storage', message, init);
  }

  static auth(message?: string, init?: AppErrorInit): AppError {
    return new AppError('auth', message, init);
  }

  static cancelled(message?: string, init?: AppErrorInit): AppError {
    return new AppError('cancelled', message, init);
  }

  static unknown(message?: string, init?: AppErrorInit): AppError {
    return new AppError('unknown', message, init);
  }

  withCause(cause: unknown): AppError {
    return new AppError(this.kind, this.message, {
      code: this.code,
      retryable: this.retryable,
      details: this.details,
      cause,
    });
  }
}

export type Result<T, E = AppError> = { ok: true; value: T } | { ok: false; error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E = AppError>(error: E): Result<never, E> {
  return { ok: false, error };
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

export function kindOf(error: unknown): AppErrorKind {
  if (error instanceof AppError) return error.kind;
  const candidate = error as { name?: string; code?: string } | null;
  if (candidate?.code === 'ETIMEDOUT') return 'network';
  if (candidate?.name === 'AbortError') return 'cancelled';
  if (candidate?.name === 'SyntaxError') return 'parse';
  return 'unknown';
}

export function toAppError(error: unknown, fallbackKind: AppErrorKind = 'unknown'): AppError {
  if (error instanceof AppError) return error;
  const candidate = error as { name?: string; code?: string; message?: string } | null;
  if (candidate?.code === 'ETIMEDOUT') {
    return new AppError('network', candidate.message, {
      code: candidate.code,
      cause: error,
    });
  }
  if (candidate?.name === 'AbortError') {
    return new AppError('cancelled', candidate.message, { cause: error });
  }
  const message =
    error instanceof Error
      ? error.message || error.name
      : typeof error === 'string'
        ? error
        : undefined;
  const kind = candidate?.name === 'SyntaxError' ? 'parse' : fallbackKind;
  return new AppError(kind, message, { cause: error });
}

export async function tryCatch<T>(
  fn: () => Promise<T> | T,
  fallbackKind: AppErrorKind = 'unknown',
): Promise<Result<T>> {
  try {
    return ok(await fn());
  } catch (error) {
    return err(toAppError(error, fallbackKind));
  }
}

export function mapResult<T, U, E>(result: Result<T, E>, fn: (value: T) => U): Result<U, E> {
  return result.ok ? ok(fn(result.value)) : result;
}

export function flatMapResult<T, U, E>(
  result: Result<T, E>,
  fn: (value: T) => Result<U, E>,
): Result<U, E> {
  return result.ok ? fn(result.value) : result;
}

export function unwrapOr<T, E>(result: Result<T, E>, fallback: T): T {
  return result.ok ? result.value : fallback;
}

export function isCancelledError(error: unknown): boolean {
  return kindOf(error) === 'cancelled';
}

export function describeCauseChain(error: unknown, limit = 5): string[] {
  const chain: string[] = [];
  let current: unknown = error;
  let depth = 0;
  while (current !== undefined && depth < limit) {
    if (current instanceof Error) {
      chain.push(`${current.name}: ${current.message}`);
      current = (current as { cause?: unknown }).cause;
    } else {
      chain.push(String(current));
      break;
    }
    depth += 1;
  }
  return chain;
}
