import { delay, systemClock, type Clock } from './clock';
import type { Logger } from './log';
import { AppError, toAppError } from './result';

export type HttpBody = string | Uint8Array | Record<string, unknown>;

export type RequestOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: HttpBody;
  signal?: AbortSignal;
  timeoutMs: number;
  retries?: number;
  retryDelayMs?: number;
};

export type HttpResponse = {
  status: number;
  headers: Record<string, string>;
  text: string;
  url: string;
};

export interface HttpClient {
  request(url: string, init: RequestOptions & { timeoutMs: number }): Promise<HttpResponse>;
}

/**
 * Headers common to every YouTube / legacy HTTP request path. Only fields
 * identical across all call sites are centralized here; path-specific Accept
 * and User-Agent headers stay local to their call site, so no request gains or
 * loses a header field.
 */
export const COMMON_BROWSER_HEADERS: Record<string, string> = {
  'Accept-Language': 'en-US,en;q=0.9',
};

export type FetchResponseLike = {
  status: number;
  url?: string;
  headers?:
    { forEach?: (cb: (value: string, key: string) => void) => void } | Record<string, string>;
  text(): Promise<string>;
};

export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body?: string | Uint8Array;
    signal?: AbortSignal;
  },
) => Promise<FetchResponseLike>;

export type HttpClientOptions = {
  fetchImpl?: FetchLike;
  clock?: Clock;
  logger?: Logger;
  defaultHeaders?: Record<string, string>;
  defaultRetries?: number;
  defaultRetryDelayMs?: number;
  /** Upper bound (ms) for a server-directed `Retry-After` wait. Defaults to 30s. */
  defaultRetryAfterMaxMs?: number;
  createAbortController?: () => AbortController;
};

/** Parse `Retry-After` (seconds or HTTP date) into milliseconds. */
export function parseRetryAfterMs(value: unknown, now: number): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const trimmed = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Math.max(0, Number(trimmed) * 1000);
  }
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

function headersToRecord(headers: FetchResponseLike['headers']): Record<string, string> {
  if (!headers) return {};
  if (typeof headers.forEach === 'function') {
    const record: Record<string, string> = {};
    headers.forEach((value, key) => {
      record[key.toLowerCase()] = value;
    });
    return record;
  }
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );
}

export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

export function createHttpClient(options: HttpClientOptions = {}): HttpClient {
  const fetchImpl =
    options.fetchImpl ??
    ((url, init) =>
      fetch(url, {
        ...init,
        body: init.body as unknown as BodyInit | undefined,
      }) as unknown as Promise<FetchResponseLike>);
  const clock = options.clock ?? systemClock;
  const createAbort = options.createAbortController ?? (() => new AbortController());
  const defaultRetries = options.defaultRetries ?? 0;
  const defaultRetryDelayMs = options.defaultRetryDelayMs ?? 300;
  const defaultRetryAfterMaxMs = options.defaultRetryAfterMaxMs ?? 30_000;

  /**
   * Resolve the wait before the next retry. A server `Retry-After` header on a
   * retryable response is honoured first (clamped to the configured cap);
   * otherwise the existing linear backoff (`baseDelay * attempt`) is used.
   */
  const retryDelayMs = (
    response: HttpResponse | null,
    attempt: number,
    baseDelayMs: number,
  ): number => {
    if (response) {
      const retryAfter = parseRetryAfterMs(response.headers['retry-after'], clock.now());
      if (retryAfter !== null) {
        return Math.max(0, Math.min(defaultRetryAfterMaxMs, retryAfter));
      }
    }
    return baseDelayMs * attempt;
  };

  const requestOnce = async (url: string, init: RequestOptions): Promise<HttpResponse> => {
    const controller = createAbort();
    let timedOut = false;
    const timeoutMs = Math.max(1, init.timeoutMs);
    const timer = clock.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const externalSignal = init.signal;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        clock.clearTimeout(timer);
        throw new AppError('cancelled', 'Request cancelled');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const headers: Record<string, string> = {
        ...(options.defaultHeaders ?? {}),
        ...(init.headers ?? {}),
      };
      let body: string | Uint8Array | undefined;
      if (init.body !== undefined) {
        if (typeof init.body === 'string' || init.body instanceof Uint8Array) {
          body = init.body;
        } else {
          body = JSON.stringify(init.body);
          if (!headers['Content-Type'] && !headers['content-type']) {
            headers['Content-Type'] = 'application/json';
          }
        }
      }
      const response = await fetchImpl(url, {
        method: (init.method ?? 'GET').toUpperCase(),
        headers,
        body,
        signal: controller.signal,
      });
      const text = await response.text();
      return {
        status: response.status,
        headers: headersToRecord(response.headers),
        text,
        url: response.url ?? url,
      };
    } catch (error) {
      if (externalSignal?.aborted) {
        throw new AppError('cancelled', 'Request cancelled', { cause: error });
      }
      if (timedOut || controller.signal.aborted) {
        throw AppError.network('Request timed out', {
          code: 'ETIMEDOUT',
          retryable: true,
          cause: error,
        });
      }
      throw toAppError(error, 'network');
    } finally {
      clock.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  };

  return {
    async request(url, init) {
      const retries = Math.max(0, init.retries ?? defaultRetries);
      const baseDelayMs = Math.max(0, init.retryDelayMs ?? defaultRetryDelayMs);
      let attempt = 0;
      for (;;) {
        try {
          const response = await requestOnce(url, init);
          if (isRetryableStatus(response.status) && attempt < retries && !init.signal?.aborted) {
            attempt += 1;
            options.logger?.warn('http retryable status', {
              url,
              status: response.status,
              attempt,
            });
            await delay(retryDelayMs(response, attempt, baseDelayMs), clock);
            continue;
          }
          return response;
        } catch (error) {
          const appError = toAppError(error, 'network');
          if (
            appError.kind === 'network' &&
            appError.retryable &&
            attempt < retries &&
            !init.signal?.aborted
          ) {
            attempt += 1;
            options.logger?.warn(
              'http retry after error',
              {
                url,
                attempt,
              },
              appError,
            );
            await delay(retryDelayMs(null, attempt, baseDelayMs), clock);
            continue;
          }
          throw appError;
        }
      }
    },
  };
}

export async function readJsonResponse<T>(response: HttpResponse): Promise<T> {
  try {
    return JSON.parse(response.text) as T;
  } catch (error) {
    throw AppError.parse('Invalid JSON response', { cause: error });
  }
}
