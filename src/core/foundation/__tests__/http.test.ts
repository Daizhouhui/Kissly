import {
  createHttpClient,
  createManualClock,
  parseRetryAfterMs,
  type Clock,
  type FetchLike,
  type ManualClock,
  type RequestOptions,
} from '../index';

const REQUEST_INIT: RequestOptions = { timeoutMs: 1_000 };
/** Timeout timers share the clock; keep only the retry backoff delays. */
const retryDelays = (delays: number[]): number[] =>
  delays.filter((delay) => delay !== REQUEST_INIT.timeoutMs);

function resolveSoon<T>(): Promise<T> {
  return new Promise((resolve) => setImmediate(() => resolve(undefined as T)));
}

async function runWithClock<T>(clock: ManualClock, promise: Promise<T>): Promise<T> {
  let settled = false;
  let value: T | undefined;
  let failure: unknown;
  promise.then(
    (result) => {
      value = result;
      settled = true;
    },
    (error: unknown) => {
      failure = error;
      settled = true;
    },
  );
  for (let index = 0; index < 4000 && !settled; index += 1) {
    clock.advance(25);
    await resolveSoon<undefined>();
  }
  if (failure !== undefined) throw failure;
  return value as T;
}

function fetchReturning(status: number, headers: Record<string, string> = {}) {
  const calls: number[] = [];
  const fetchImpl: FetchLike = () => {
    calls.push(1);
    return Promise.resolve({
      status,
      headers,
      text: () => Promise.resolve('{}'),
      url: 'https://example.test',
    });
  };
  return { fetchImpl, calls };
}

/** Manual clock that records the delay handed to each scheduled timer. */
function recordingClock(base: ManualClock): { clock: Clock; delays: number[] } {
  const delays: number[] = [];
  const clock: Clock = {
    now: () => base.now(),
    setTimeout: (callback, ms) => {
      delays.push(ms);
      return base.setTimeout(callback, ms);
    },
    clearTimeout: (handle) => base.clearTimeout(handle),
  };
  return { clock, delays };
}

describe('http retry backoff', () => {
  it('parses Retry-After seconds and HTTP dates', () => {
    expect(parseRetryAfterMs('2', 1_000_000)).toBe(2_000);
    expect(parseRetryAfterMs('0.5', 1_000_000)).toBe(500);
    expect(parseRetryAfterMs('', 1_000_000)).toBeNull();
    expect(parseRetryAfterMs(undefined, 1_000_000)).toBeNull();
    expect(parseRetryAfterMs('not-a-date', 1_000_000)).toBeNull();
    const future = new Date(1_000_000 + 4_000).toUTCString();
    expect(parseRetryAfterMs(future, 1_000_000)).toBe(4_000);
  });

  it('honors a Retry-After header on a retryable 429', async () => {
    const base = createManualClock(1_000_000);
    const { clock, delays } = recordingClock(base);
    const { fetchImpl, calls } = fetchReturning(429, { 'retry-after': '2' });
    const client = createHttpClient({
      fetchImpl,
      clock,
      defaultRetries: 1,
      defaultRetryDelayMs: 300,
    });

    const response = await runWithClock(base, client.request('https://example.test', REQUEST_INIT));

    expect(calls).toHaveLength(2);
    expect(response.status).toBe(429);
    expect(retryDelays(delays)).toEqual([2_000]);
  });

  it('clamps a long Retry-After to the configured maximum', async () => {
    const base = createManualClock(1_000_000);
    const { clock, delays } = recordingClock(base);
    const { fetchImpl, calls } = fetchReturning(429, { 'retry-after': '10' });
    const client = createHttpClient({
      fetchImpl,
      clock,
      defaultRetries: 1,
      defaultRetryDelayMs: 300,
      defaultRetryAfterMaxMs: 500,
    });

    const response = await runWithClock(base, client.request('https://example.test', REQUEST_INIT));

    expect(calls).toHaveLength(2);
    expect(response.status).toBe(429);
    expect(retryDelays(delays)).toEqual([500]);
  });

  it('falls back to linear backoff when Retry-After is absent', async () => {
    const base = createManualClock(1_000_000);
    const { clock, delays } = recordingClock(base);
    const { fetchImpl, calls } = fetchReturning(429);
    const client = createHttpClient({
      fetchImpl,
      clock,
      defaultRetries: 1,
      defaultRetryDelayMs: 300,
    });

    const response = await runWithClock(base, client.request('https://example.test', REQUEST_INIT));

    expect(calls).toHaveLength(2);
    expect(response.status).toBe(429);
    expect(retryDelays(delays)).toEqual([300]);
  });

  it('does not retry a non-retryable 401', async () => {
    const base = createManualClock(1_000_000);
    const { clock, delays } = recordingClock(base);
    const { fetchImpl, calls } = fetchReturning(401);
    const client = createHttpClient({
      fetchImpl,
      clock,
      defaultRetries: 1,
      defaultRetryDelayMs: 300,
    });

    const response = await runWithClock(base, client.request('https://example.test', REQUEST_INIT));

    expect(calls).toHaveLength(1);
    expect(response.status).toBe(401);
    expect(retryDelays(delays)).toEqual([]);
  });

  it('retries a transient network error on the next attempt', async () => {
    const base = createManualClock(1_000_000);
    const { clock, delays } = recordingClock(base);
    let attempts = 0;
    const calls: number[] = [];
    const fetchImpl: FetchLike = () => {
      calls.push(1);
      if (attempts === 0) {
        attempts += 1;
        return Promise.reject(new Error('network down'));
      }
      return Promise.resolve({
        status: 200,
        headers: {},
        text: () => Promise.resolve('ok'),
        url: 'https://example.test',
      });
    };
    const client = createHttpClient({
      fetchImpl,
      clock,
      defaultRetries: 1,
      defaultRetryDelayMs: 300,
    });

    const response = await runWithClock(base, client.request('https://example.test', REQUEST_INIT));

    expect(calls).toHaveLength(2);
    expect(response.status).toBe(200);
    expect(retryDelays(delays)).toHaveLength(1);
  });
});
