import { createMemoryKeyValueStore } from '../../foundation/kv';
import { AppError } from '../../foundation/result';
import { createFakeHttp, response } from '../../../../test/support/fakeHttp';
import { InnertubeClient, type InnertubeClientConfig } from '../client';
import { createChannelSource, createVideoSource, raiseProviderError } from '../sources';
import { CaptionProviderError } from '../types';

const webClient: InnertubeClientConfig = {
  name: 'WEB',
  version: '2.20260101.00.00',
  key: 'key-web',
  headers: {},
};

function makeClient() {
  const { http, calls } = createFakeHttp(() => response(200, '{}'));
  return { client: new InnertubeClient({ http, clients: [webClient] }), calls };
}

describe('youtube-data video source facade', () => {
  it('delegates metadata, tracks and cues to the innertube client and provider', async () => {
    const { client } = makeClient();
    const source = createVideoSource({ client });

    expect(source.client).toBe(client);
    expect(typeof source.provider.listTracksResult).toBe('function');
    expect(typeof source.captionProvider.listTracks).toBe('function');

    const meta = await source.getVideo('abc');
    expect(meta.ok).toBe(false);

    const tracks = await source.getTracks('abc');
    expect(tracks.ok).toBe(false);

    const cues = await source.fetchCues({
      baseUrl: '',
      languageCode: 'en',
      name: 'track',
    });
    expect(cues.ok).toBe(false);
  });

  it('exposes a promise-shaped provider that raises CaptionProviderError on failure', async () => {
    const { client } = makeClient();
    const source = createVideoSource({ client });

    await expect(source.captionProvider.listTracks('abc')).rejects.toBeInstanceOf(
      CaptionProviderError,
    );
    await expect(
      source.captionProvider.fetchCues({ baseUrl: '', languageCode: 'en', name: 'track' }),
    ).rejects.toBeInstanceOf(CaptionProviderError);
  });
});

describe('youtube-data provider error raising', () => {
  it('wraps an AppError in a CaptionProviderError carrying the original error', () => {
    const appError = AppError.network('boom', { code: 'caption_network_failed' });
    let caught: unknown;
    try {
      raiseProviderError(appError);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CaptionProviderError);
    expect((caught as CaptionProviderError).appError).toBe(appError);
  });
});

describe('youtube-data channel source KV feed cache guards', () => {
  const FEED_XML =
    '<?xml version="1.0" encoding="UTF-8"?><feed><title>Test</title><entry><yt:videoId>v1</yt:videoId><title>One</title><published>2026-01-01T00:00:00Z</published></entry></feed>';

  it('treats malformed persisted feed entries as cache misses and reloads', async () => {
    const kv = createMemoryKeyValueStore({
      'yt-feed:v1:UCnull': null,
      'yt-feed:v1:UCnoat': { items: [] },
      'yt-feed:v1:UCnoitems': {
        at: 1,
        channel: { channelId: 'x', title: 't', author: 'a' },
      },
      'yt-feed:v1:UCnochannel': { at: 1, items: [], channel: null },
    });
    const { http, calls } = createFakeHttp(() => response(200, FEED_XML));
    const client = new InnertubeClient({ http, clients: [webClient] });
    const source = createChannelSource({ client, kv });

    for (const channelId of ['UCnull', 'UCnoat', 'UCnoitems', 'UCnochannel']) {
      const result = await source.listVideos(channelId);
      expect(result.ok).toBe(true);
    }
    expect(calls).toHaveLength(4);
  });
});
