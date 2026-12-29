import { createManualClock } from '../../foundation/clock';
import { RequestBudget } from '../budget';
import { InnertubeClient, isInnertubeErrorPayload, type InnertubeClientConfig } from '../client';
import { createFakeHttp, response } from '../../../../test/support/fakeHttp';

const fastClient: InnertubeClientConfig = {
  name: 'ANDROID',
  version: '1',
  key: 'key-a',
  headers: { 'X-Youtube-Client-Name': '3' },
};

const secondClient: InnertubeClientConfig = {
  name: 'IOS',
  version: '2',
  key: 'key-b',
  headers: { 'X-Youtube-Client-Name': '5' },
};

function playerJson(videoId: string, withCaptions = true): string {
  return JSON.stringify({
    videoDetails: {
      videoId,
      title: 'Title',
      author: 'Author',
      lengthSeconds: '60',
    },
    captions: withCaptions
      ? {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                baseUrl: `https://www.youtube.com/api/timedtext?v=${videoId}`,
                languageCode: 'en',
                name: { simpleText: 'English' },
              },
            ],
          },
        }
      : undefined,
  });
}

describe('InnertubeClient', () => {
  it('returns metadata from the first client that answers with captions', async () => {
    const { http, calls } = createFakeHttp(({ init }) => {
      const body = init.body as { videoId: string };
      return response(200, playerJson(body.videoId));
    });
    const client = new InnertubeClient({
      http,
      clients: [fastClient, secondClient],
    });
    const result = await client.getVideoMeta('abc');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.videoId).toBe('abc');
    expect(result.value.captionTracks).toHaveLength(1);
    expect(calls[0].url).toContain('/youtubei/v1/player?key=key-a');
    expect(calls[0].init.method).toBe('POST');
    const body = calls[0].init.body as { videoId: string; context: unknown };
    expect(body.videoId).toBe('abc');
  });

  it('falls back to later clients when primary clients fail', async () => {
    const { http, calls } = createFakeHttp(({ init }) => {
      const body = init.body as { videoId: string };
      const headers = init.headers ?? {};
      if (headers['X-Youtube-Client-Name'] === '5') {
        return response(200, playerJson(body.videoId));
      }
      return response(500, 'server error');
    });
    const client = new InnertubeClient({
      http,
      clients: [fastClient, secondClient],
    });
    const result = await client.getVideoMeta('abc');
    expect(result.ok).toBe(true);
    expect(calls.length).toBeGreaterThanOrEqual(2);
  });

  it('uses the watch page when innertube clients produce no metadata', async () => {
    const html = `<html><script>ytInitialPlayerResponse = ${playerJson('abc')};</script></html>`;
    const { http, calls } = createFakeHttp(({ url }) => {
      if (url.includes('/watch?')) return response(200, html, url);
      return response(200, JSON.stringify({ playabilityStatus: { status: 'ERROR' } }));
    });
    const client = new InnertubeClient({ http, clients: [fastClient] });
    const result = await client.getVideoMeta('abc');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.videoId).toBe('abc');
    expect(calls.some((call) => call.url.includes('/watch?'))).toBe(true);
  });

  it('returns a network error with code when every path fails', async () => {
    const { http } = createFakeHttp(() => response(503, 'unavailable'));
    const client = new InnertubeClient({
      http,
      clients: [fastClient],
      totalTimeoutMs: 500,
      clientTimeoutMs: 100,
    });
    const result = await client.getVideoMeta('abc');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('network');
    expect(result.error.code).toBe('video_meta_unavailable');
  });

  it('rejects an empty video id', async () => {
    const { http } = createFakeHttp(() => response(200, '{}'));
    const client = new InnertubeClient({ http, clients: [fastClient] });
    const result = await client.getVideoMeta('  ');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('invalid_video_id');
  });

  it('enforces the response size budget', async () => {
    const { http } = createFakeHttp(() => response(200, playerJson('abc')));
    const budget = new RequestBudget({ maxResponseBytes: 10 });
    const client = new InnertubeClient({
      http,
      budget,
      clients: [fastClient],
    });
    const result = await client.fetchText('https://example.test/big', {
      timeoutMs: 100,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('response_too_large');
    expect(budget.snapshot().totalRequests).toBe(1);
  });

  it('converts transport failures into network errors', async () => {
    const { http } = createFakeHttp(() => {
      throw new Error('boom');
    });
    const client = new InnertubeClient({ http, clients: [fastClient] });
    const result = await client.fetchText('https://example.test', {
      timeoutMs: 100,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('network');
  });

  it('respects the total timeout deadline using the injected clock', async () => {
    const clock = createManualClock(0);
    const { http } = createFakeHttp(() => response(500, 'nope'));
    const client = new InnertubeClient({
      http,
      clock,
      clients: [fastClient, secondClient],
      totalTimeoutMs: 100,
      clientTimeoutMs: 20,
    });
    const result = await client.getVideoMeta('abc');
    expect(result.ok).toBe(false);
  });

  it('returns as soon as a primary client already has captions', async () => {
    const { http } = createFakeHttp(({ init }) => {
      const headers = init.headers ?? {};
      if (headers['X-Youtube-Client-Name'] === '3') {
        return response(200, playerJson('v1'));
      }
      return new Promise((resolve) => setTimeout(() => resolve(response(500, '')), 200));
    });
    const client = new InnertubeClient({
      http,
      clients: [fastClient, secondClient],
      totalTimeoutMs: 800,
      clientTimeoutMs: 400,
    });
    const startedAt = Date.now();
    const result = await client.getVideoMeta('v1');
    const elapsed = Date.now() - startedAt;
    expect(result.ok).toBe(true);
    expect(elapsed).toBeLessThan(150);
  });

  it('skips remaining clients and the watch page after the deadline', async () => {
    const clock = createManualClock(0);
    const { http, calls } = createFakeHttp(() => {
      clock.advance(200);
      return response(500, 'slow');
    });
    const thirdClient: InnertubeClientConfig = {
      name: 'WEB',
      version: '3',
      key: 'key-c',
      headers: { 'X-Youtube-Client-Name': '1' },
    };
    const client = new InnertubeClient({
      http,
      clock,
      clients: [fastClient, secondClient, thirdClient],
      totalTimeoutMs: 100,
      clientTimeoutMs: 50,
    });
    const result = await client.getVideoMeta('v1');
    expect(result.ok).toBe(false);
    expect(calls).toHaveLength(2);
    expect(calls.some((call) => call.url.includes('/watch?'))).toBe(false);
  });

  it('reports the parse error when players return non-JSON bodies', async () => {
    const { http, calls } = createFakeHttp(() => response(200, '<html>nope</html>'));
    const client = new InnertubeClient({
      http,
      clients: [fastClient],
      totalTimeoutMs: 500,
      clientTimeoutMs: 100,
    });
    const result = await client.getVideoMeta('v1');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('video_meta_unavailable');
    expect(calls.length).toBeGreaterThanOrEqual(1);
  });

  it('preserves a permanent live-offline innerTube error without hitting the watch page', async () => {
    const { http, calls } = createFakeHttp(({ url }) => {
      if (url.includes('/youtubei/v1/player')) {
        return response(
          200,
          JSON.stringify({
            error: { status: 'LIVE_STREAM_OFFLINE', code: 400, message: 'offline' },
          }),
        );
      }
      return response(404, 'missing');
    });
    const client = new InnertubeClient({
      http,
      clients: [fastClient],
      totalTimeoutMs: 500,
      clientTimeoutMs: 100,
    });
    const result = await client.getVideoMeta('v1');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('live_stream_offline');
    expect(calls.some((call) => call.url.includes('/watch?'))).toBe(false);
  });

  it('detects innerTube error envelopes in both object and string forms', () => {
    expect(isInnertubeErrorPayload({ error: { status: 'UNAVAILABLE', code: 404 } })).toBe(true);
    expect(isInnertubeErrorPayload({ error: { message: 'quota exceeded' } })).toBe(true);
    expect(isInnertubeErrorPayload({ error: 'bad request' })).toBe(true);
    expect(isInnertubeErrorPayload({ error: '' })).toBe(false);
    expect(isInnertubeErrorPayload({ error: {} })).toBe(false);
    expect(isInnertubeErrorPayload({ videoDetails: {} })).toBe(false);
    expect(isInnertubeErrorPayload(null)).toBe(false);
  });

  it('preserves a permanent innerTube error instead of flattening it to video_meta_unavailable', async () => {
    const { http, calls } = createFakeHttp(({ url }) => {
      if (url.includes('/youtubei/v1/player')) {
        return response(
          200,
          JSON.stringify({ error: { status: 'LOGIN_REQUIRED', code: 400, message: 'Sign in' } }),
        );
      }
      return response(404, 'missing');
    });
    const client = new InnertubeClient({
      http,
      clients: [fastClient],
      totalTimeoutMs: 500,
      clientTimeoutMs: 100,
    });
    const result = await client.getVideoMeta('v1');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('login_required');
    expect(result.error.details).toMatchObject({ status: 'LOGIN_REQUIRED', httpStatus: 400 });
    expect(calls.some((call) => call.url.includes('/watch?'))).toBe(false);
  });
});

describe('isInnertubeErrorPayload', () => {
  it('exposes the guard used by the player request path', () => {
    expect(typeof isInnertubeErrorPayload).toBe('function');
  });
});
