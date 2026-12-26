import { createManualClock } from '../../src/core/foundation/clock';
import {
  createHttpClient,
  isRetryableStatus,
  readJsonResponse,
} from '../../src/core/foundation/http';
import { createLogBuffer, createLogger } from '../../src/core/foundation/log';

type Call = {
  url: string;
  init: {
    method: string;
    headers: Record<string, string>;
    body?: string | Uint8Array;
    signal?: AbortSignal;
  };
};

async function flushMicrotasks(): Promise<void> {
  for (let index = 0; index < 10; index += 1) await Promise.resolve();
}

function response(status: number, text: string, headers: Record<string, string> = {}) {
  return {
    status,
    url: 'https://example.test/final',
    headers,
    async text() {
      return text;
    },
  };
}

describe('foundation/http', () => {
  it('sends JSON bodies and parses headers', async () => {
    const calls: Call[] = [];
    const client = createHttpClient({
      defaultHeaders: { 'User-Agent': 'Kissly' },
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return response(200, '{"ok":true}', { 'Content-Type': 'application/json' });
      },
    });
    const result = await client.request('https://example.test/api', {
      timeoutMs: 1000,
      method: 'post',
      body: { hello: 'world' },
      headers: { Accept: 'application/json' },
    });
    expect(result.status).toBe(200);
    expect(result.text).toBe('{"ok":true}');
    expect(result.headers['content-type']).toBe('application/json');
    expect(result.url).toBe('https://example.test/final');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers['User-Agent']).toBe('Kissly');
    expect(calls[0].init.headers['Content-Type']).toBe('application/json');
    expect(calls[0].init.body).toBe('{"hello":"world"}');
    await expect(readJsonResponse<{ ok: boolean }>(result)).resolves.toEqual({ ok: true });
    await expect(readJsonResponse({ ...result, text: 'oops' })).rejects.toMatchObject({
      kind: 'parse',
    });
  });

  it('retries retryable statuses with the injected clock', async () => {
    const clock = createManualClock();
    let attempts = 0;
    const buffer = createLogBuffer(10);
    const client = createHttpClient({
      clock,
      logger: createLogger({ buffer, minLevel: 'debug' }),
      fetchImpl: async () => {
        attempts += 1;
        return attempts < 3 ? response(503, 'busy') : response(200, 'done');
      },
      defaultRetries: 2,
      defaultRetryDelayMs: 100,
    });
    const pending = client.request('https://example.test', { timeoutMs: 1000 });
    await flushMicrotasks();
    clock.advance(100);
    await flushMicrotasks();
    clock.advance(200);
    await expect(pending).resolves.toMatchObject({ status: 200, text: 'done' });
    expect(attempts).toBe(3);
    expect(isRetryableStatus(429)).toBe(true);
    expect(isRetryableStatus(404)).toBe(false);
  });

  it('retries network errors and respects retry limit', async () => {
    const clock = createManualClock();
    let attempts = 0;
    const client = createHttpClient({
      clock,
      defaultRetries: 1,
      defaultRetryDelayMs: 10,
      fetchImpl: async () => {
        attempts += 1;
        throw new TypeError('Network request failed');
      },
    });
    const pending = client.request('https://example.test', { timeoutMs: 1000 });
    await flushMicrotasks();
    clock.advance(10);
    await expect(pending).rejects.toMatchObject({ kind: 'network' });
    expect(attempts).toBe(2);

    const noRetry = createHttpClient({
      fetchImpl: async () => {
        throw new Error('boom');
      },
    });
    await expect(noRetry.request('https://x', { timeoutMs: 100 })).rejects.toMatchObject({
      kind: 'network',
    });
  });

  it('maps timeouts and external cancellation to distinct AppError kinds', async () => {
    const clock = createManualClock();
    const hanging = (_url: string, init: { signal?: AbortSignal }) =>
      new Promise<ReturnType<typeof response>>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      });
    const client = createHttpClient({ clock, fetchImpl: hanging });
    const timedOut = client.request('https://example.test', { timeoutMs: 50 });
    clock.advance(50);
    await expect(timedOut).rejects.toMatchObject({ kind: 'network', code: 'ETIMEDOUT' });

    const controller = new AbortController();
    const cancelled = client.request('https://example.test', {
      timeoutMs: 1000,
      signal: controller.signal,
    });
    controller.abort();
    await expect(cancelled).rejects.toMatchObject({ kind: 'cancelled' });

    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    const early = client.request('https://example.test', {
      timeoutMs: 1000,
      signal: alreadyAborted.signal,
    });
    await expect(early).rejects.toMatchObject({ kind: 'cancelled' });
  });

  it('supports string bodies and header forEach response objects', async () => {
    const client = createHttpClient({
      fetchImpl: async (_url, init) => ({
        status: 201,
        headers: {
          forEach(cb: (value: string, key: string) => void) {
            cb('text/plain', 'X-Custom');
          },
        },
        async text() {
          return String(init.body);
        },
      }),
    });
    const result = await client.request('https://example.test', {
      timeoutMs: 1000,
      body: 'plain',
    });
    expect(result.headers['x-custom']).toBe('text/plain');
    expect(result.text).toBe('plain');
  });
});
