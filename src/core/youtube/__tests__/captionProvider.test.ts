import { InnertubeClient, type InnertubeClientConfig } from '../client';
import {
  captionIsComplete,
  captionQualityScore,
  captionVariants,
  createCaptionProvider,
  pickCaptionTrack,
  pickCaptionTracks,
  withAndroidClient,
  withFormat,
} from '../captionProvider';
import { CaptionProviderError, type Track } from '../types';
import { createFakeHttp, response } from '../../../../test/support/fakeHttp';

const clientConfig: InnertubeClientConfig = {
  name: 'ANDROID',
  version: '1',
  key: 'key-a',
  headers: { 'X-Youtube-Client-Name': '3' },
};

const track: Track = {
  languageCode: 'en',
  baseUrl: 'https://captions.example/en',
  name: 'English',
};

const completeText = `WEBVTT

00:00:00.000 --> 00:00:05.000
one

00:00:05.000 --> 00:00:10.000
two
`;

function providerFor(handler: Parameters<typeof createFakeHttp>[0]) {
  const { http, calls } = createFakeHttp(handler);
  const client = new InnertubeClient({ http, clients: [clientConfig] });
  const provider = createCaptionProvider({
    client,
    fastTimeoutMs: 50,
    slowTimeoutMs: 50,
  });
  return { provider, client, calls };
}

describe('legacy caption-fetch oracle', () => {
  it('a complete original track stops after one caption request', async () => {
    const { provider, calls } = providerFor(() => response(200, completeText));
    const cues = await provider.fetchCuesResult(track, { durationSeconds: 10 });
    expect(cues.ok).toBe(true);
    if (!cues.ok) return;
    expect(cues.value.length).toBeGreaterThan(0);
    expect(cues.value[cues.value.length - 1].end).toBe(10);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(track.baseUrl);
  });

  it('a truncated track tries the next format but stops once complete', async () => {
    const { provider, calls } = providerFor(({ url }) =>
      response(
        200,
        url === track.baseUrl
          ? 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\ntruncated\n'
          : completeText,
      ),
    );
    const cues = await provider.fetchCuesResult(track, { durationSeconds: 10 });
    expect(cues.ok).toBe(true);
    if (!cues.ok) return;
    expect(cues.value[cues.value.length - 1].end).toBe(10);
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toMatch(/fmt=json3/);
    expect(calls[1].url).toMatch(/c=ANDROID/);
  });

  it('falls back across all formats when the preferred ones are truncated', async () => {
    const { provider, calls } = providerFor(({ url }) => {
      if (url.includes('fmt=srv3')) {
        return response(200, completeText);
      }
      return response(200, 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nshort\n');
    });
    const cues = await provider.fetchCuesResult(track, { durationSeconds: 10 });
    expect(cues.ok).toBe(true);
    expect(calls.length).toBeGreaterThan(2);
  });

  it('returns an explicit parse error when no format yields cues', async () => {
    const { provider } = providerFor(() => response(404, 'not found'));
    const result = await provider.fetchCuesResult(track);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('parse');
    expect(result.error.code).toBe('no_caption_data');
    expect(result.error.details).toMatchObject({
      attempts: 7,
      failures: { http: 7, network: 0, timeout: 0 },
      lastCode: 'http_404',
      lastStatus: 404,
    });
  });

  it('reports a network failure instead of no_caption_data when all variants are unreachable', async () => {
    const { provider, calls } = providerFor(() => {
      throw new Error('offline');
    });
    const result = await provider.fetchCuesResult(track);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('network');
    expect(result.error.code).toBe('caption_network_failed');
    expect(result.error.retryable).toBe(true);
    expect(result.error.details).toMatchObject({
      attempts: 7,
      failures: { network: 7, timeout: 0 },
      lastCode: 'network',
    });
    expect(calls).toHaveLength(7);
  });

  it('reports a network failure when every variant times out', async () => {
    const { provider } = providerFor(() => {
      throw Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' });
    });
    const result = await provider.fetchCuesResult(track);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('network');
    expect(result.error.code).toBe('caption_network_failed');
    expect(result.error.details).toMatchObject({
      attempts: 7,
      failures: { timeout: 7, network: 0 },
      lastCode: 'ETIMEDOUT',
    });
  });

  it('keeps no_caption_data when the endpoint answered for some variants', async () => {
    let seen = 0;
    const { provider } = providerFor(() => {
      seen += 1;
      if (seen <= 2) throw new Error('offline');
      if (seen === 3) return response(200, '   ');
      return response(404, 'not found');
    });
    const result = await provider.fetchCuesResult(track);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('parse');
    expect(result.error.code).toBe('no_caption_data');
    expect(result.error.details).toMatchObject({
      attempts: 7,
      failures: { network: 2, http: 4, empty: 1 },
      lastCode: 'http_404',
    });
  });

  it('throws CaptionProviderError from the promise-shaped interface', async () => {
    const { provider } = providerFor(() => response(404, 'not found'));
    await expect(provider.fetchCues(track)).rejects.toBeInstanceOf(CaptionProviderError);
  });

  it('rejects a track without baseUrl', async () => {
    const { provider } = providerFor(() => response(200, completeText));
    const result = await provider.fetchCuesResult({
      languageCode: 'en',
      baseUrl: '',
      name: 'bad',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('invalid_track');
  });
});

describe('listTracks', () => {
  it('returns the caption tracks of the video', async () => {
    const payload = {
      videoDetails: { videoId: 'abc', title: 'T', author: 'A' },
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            {
              baseUrl: 'https://www.youtube.com/api/timedtext?v=abc',
              languageCode: 'en',
              name: { simpleText: 'English' },
            },
          ],
        },
      },
    };
    const { provider } = providerFor(() => response(200, JSON.stringify(payload)));
    const tracks = await provider.listTracks('abc');
    expect(tracks).toHaveLength(1);
    expect(tracks[0].languageCode).toBe('en');
  });

  it('throws on metadata failure through the promise interface', async () => {
    const { provider } = providerFor(() => response(500, 'nope'));
    await expect(provider.listTracks('abc')).rejects.toBeInstanceOf(CaptionProviderError);
  });
});

describe('track selection and scoring helpers', () => {
  const tracks: Track[] = [
    { baseUrl: 'https://x.test/en-asr', languageCode: 'en', name: 'English ASR', kind: 'asr' },
    { baseUrl: 'https://x.test/en-manual', languageCode: 'en', name: 'English', kind: '' },
    { baseUrl: 'https://x.test/zh', languageCode: 'zh', name: 'Chinese', kind: '' },
    { baseUrl: 'https://x.test/en-manual', languageCode: 'en', name: 'English dup', kind: '' },
  ];

  it('prefers manual tracks of the preferred language and dedupes', () => {
    const picked = pickCaptionTracks(tracks, 'en-US');
    expect(picked[0].baseUrl).toBe('https://x.test/en-manual');
    expect(picked).toHaveLength(2);
    expect(picked[1].baseUrl).toBe('https://x.test/en-asr');
    expect(pickCaptionTrack(tracks, 'en')?.baseUrl).toBe('https://x.test/en-manual');
  });

  it('falls back to all tracks when the preferred language is absent', () => {
    const picked = pickCaptionTracks(tracks, 'ja');
    expect(picked[0].baseUrl).toBe('https://x.test/en-manual');
    expect(picked.length).toBeLessThanOrEqual(3);
  });

  it('returns null/empty for empty track lists', () => {
    expect(pickCaptionTrack([], 'en')).toBeNull();
    expect(pickCaptionTracks([], 'en')).toEqual([]);
  });

  it('scores longer, denser, gap-free captions higher', () => {
    const sparse = [
      { start: 0, end: 1, text: 'a' },
      { start: 20, end: 21, text: 'b' },
    ];
    const dense = [
      { start: 0, end: 5, text: 'hello world' },
      { start: 5, end: 10, text: 'second line' },
    ];
    expect(captionQualityScore(dense, 10)).toBeGreaterThan(captionQualityScore(sparse, 10));
    expect(captionQualityScore([], 10)).toBe(0);
    expect(captionIsComplete(dense, 10)).toBe(true);
    expect(captionIsComplete(sparse, 10)).toBe(false);
    expect(captionIsComplete(dense, 0)).toBe(false);
  });

  it('builds all seven caption variants with format and client parameters', () => {
    const variants = captionVariants('https://x.test/t?v=1');
    expect(variants).toHaveLength(7);
    expect(withFormat('https://x.test/t?v=1&fmt=vtt', 'json3')).toBe(
      'https://x.test/t?v=1&fmt=json3',
    );
    expect(withFormat('https://x.test/t?v=1', 'json3')).toBe('https://x.test/t?v=1&fmt=json3');
    expect(withAndroidClient('https://x.test/t?c=WEB')).toBe('https://x.test/t?c=ANDROID');
    expect(withAndroidClient('https://x.test/t')).toBe('https://x.test/t?c=ANDROID');
  });
});
