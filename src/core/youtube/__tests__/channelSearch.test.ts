import { createFakeHttp, response } from '../../../../test/support/fakeHttp';
import { InnertubeClient } from '../client';
import {
  createChannelSearch,
  parseChannelSearchPage,
  parseSubscriberCount,
  sortChannelsBySubscribers,
  type ChannelSearchResult,
} from '../channelSearch';

const webClient = {
  name: 'WEB',
  version: '2.20260101.00.00',
  key: 'web-key',
  headers: {},
};

const payload = {
  contents: {
    twoColumnSearchResultsRenderer: {
      primaryContents: {
        sectionListRenderer: {
          contents: [
            {
              itemSectionRenderer: {
                contents: [
                  {
                    channelRenderer: {
                      channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa',
                      title: { simpleText: 'Alpha Channel' },
                      navigationEndpoint: {
                        browseEndpoint: { canonicalBaseUrl: '/@alpha' },
                      },
                      subscriberCountText: { simpleText: '107K subscribers' },
                      videoCountText: { simpleText: '1,234 videos' },
                      thumbnail: { thumbnails: [{ url: '//yt3.ggpht.com/a.jpg' }] },
                      descriptionSnippet: { runs: [{ text: 'Alpha ' }, { text: 'desc' }] },
                      ownerBadges: [
                        {
                          metadataBadgeRenderer: {
                            style: 'BADGE_STYLE_TYPE_VERIFIED',
                            tooltip: 'Verified',
                          },
                        },
                      ],
                    },
                  },
                  {
                    gridChannelRenderer: {
                      channelId: 'UCbbbbbbbbbbbbbbbbbbbbbb',
                      title: { runs: [{ text: 'Beta' }] },
                      subscriberCountText: { simpleText: '@beta' },
                      videoCountText: { simpleText: '2.5M subscribers' },
                    },
                  },
                  {
                    channelRenderer: {
                      channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa',
                      title: { simpleText: 'Duplicate' },
                    },
                  },
                  {
                    channelRenderer: {
                      channelId: 'not-a-channel',
                      title: { simpleText: 'Bad' },
                    },
                  },
                ],
              },
            },
            {
              continuationItemRenderer: {
                continuationEndpoint: { continuationCommand: { token: 'next-token' } },
              },
            },
          ],
        },
      },
    },
  },
};

describe('youtube-data channel search parsing', () => {
  it('parses localized subscriber counts into comparable numbers', () => {
    expect(parseSubscriberCount(undefined)).toBe(0);
    expect(parseSubscriberCount('')).toBe(0);
    expect(parseSubscriberCount('1.2M subscribers')).toBe(1_200_000);
    expect(parseSubscriberCount('14,3 M de suscriptores')).toBe(14_300_000);
    expect(parseSubscriberCount('950 mil')).toBe(950_000);
    expect(parseSubscriberCount('1,234 subscribers')).toBe(1_234);
    expect(parseSubscriberCount('1.2万')).toBe(12_000);
    expect(parseSubscriberCount('1.2亿')).toBe(120_000_000);
    expect(parseSubscriberCount('1.2억')).toBe(120_000_000);
    expect(parseSubscriberCount('1.2만')).toBe(12_000);
    expect(parseSubscriberCount('1.2천')).toBe(1_200);
    expect(parseSubscriberCount('1.2千')).toBe(1_200);
    expect(parseSubscriberCount('1.2K')).toBe(1_200);
    expect(parseSubscriberCount('1.2B')).toBe(1_200_000_000);
    expect(parseSubscriberCount('1.2 milliarden')).toBe(1_200_000_000);
    expect(parseSubscriberCount('no numbers')).toBe(0);
  });

  it('sorts channels by subscribers, then video count, then title', () => {
    const channels: ChannelSearchResult[] = [
      { channelId: 'UC1', title: 'Zeta', subscriberCountValue: 100 },
      { channelId: 'UC2', title: 'Beta', subscriberCountValue: 100, videoCount: '10 videos' },
      { channelId: 'UC3', title: 'Alpha', subscriberCountValue: 100, videoCount: '5 videos' },
      { channelId: 'UC4', title: 'Gamma', subscriberCountValue: 500 },
    ];
    expect(sortChannelsBySubscribers(channels).map((item) => item.channelId)).toEqual([
      'UC4',
      'UC3',
      'UC2',
      'UC1',
    ]);
  });

  it('parses channel renderers, swapped count fields, badges and continuation', () => {
    const page = parseChannelSearchPage(payload);
    expect(page.channels).toHaveLength(2);
    expect(page.channels[0]).toMatchObject({
      channelId: 'UCbbbbbbbbbbbbbbbbbbbbbb',
      title: 'Beta',
      handle: '@beta',
      subscriberCount: '2.5M subscribers',
      subscriberCountValue: 2_500_000,
      videoCount: undefined,
      verified: false,
    });
    expect(page.channels[1]).toMatchObject({
      channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa',
      title: 'Alpha Channel',
      handle: '@alpha',
      avatar: 'https://yt3.ggpht.com/a.jpg',
      subscriberCount: '107K subscribers',
      subscriberCountValue: 107_000,
      videoCount: '1,234 videos',
      description: 'Alpha desc',
      verified: true,
    });
    expect(page.continuation).toBe('next-token');
    expect(parseChannelSearchPage(payload, 'next-token').continuation).toBeUndefined();
  });

  it('falls back to generic continuation tokens when no item token exists', () => {
    const page = parseChannelSearchPage({
      continuationCommand: { token: 'generic-token' },
      contents: [],
    });
    expect(page.channels).toEqual([]);
    expect(page.continuation).toBe('generic-token');
  });
});

describe('youtube-data channel search client', () => {
  it('posts a channel-filtered search and limits results', async () => {
    const { http, calls } = createFakeHttp(() => response(200, JSON.stringify(payload)));
    const client = new InnertubeClient({ http, clients: [webClient] });
    const search = createChannelSearch({ client, limit: 1 });
    const result = await search.searchChannels('  alpha  ');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(1);
    expect(result.value[0].channelId).toBe('UCbbbbbbbbbbbbbbbbbbbbbb');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      'https://www.youtube.com/youtubei/v1/search?key=web-key&prettyPrint=false',
    );
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers).toMatchObject({
      'Content-Type': 'application/json',
      Origin: 'https://www.youtube.com',
      Referer: 'https://www.youtube.com/',
    });
    expect(calls[0].init.body).toEqual({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20260101.00.00',
          hl: 'en',
          gl: 'US',
        },
      },
      query: 'alpha',
      params: 'EgIQAg%3D%3D',
    });
  });

  it('returns an empty list for a blank query without a request', async () => {
    const { http, calls } = createFakeHttp(() => response(200, '{}'));
    const client = new InnertubeClient({ http, clients: [webClient] });
    const search = createChannelSearch({ client });
    expect(await search.searchChannels('   ')).toEqual({ ok: true, value: [] });
    expect(await search.searchChannelsPage()).toEqual({
      ok: true,
      value: { channels: [], continuation: undefined },
    });
    expect(calls).toHaveLength(0);
  });

  it('uses the client WEB config key or an injected key and rejects a missing key', async () => {
    const injected = createFakeHttp(() => response(200, JSON.stringify(payload)));
    const injectedClient = new InnertubeClient({ http: injected.http, clients: [webClient] });
    await createChannelSearch({ client: injectedClient, searchKey: 'injected-key' }).searchChannels(
      'alpha',
    );
    expect(injected.calls[0].url).toBe(
      'https://www.youtube.com/youtubei/v1/search?key=injected-key&prettyPrint=false',
    );

    const missing = createFakeHttp(() => response(200, JSON.stringify(payload)));
    const missingClient = new InnertubeClient({ http: missing.http, clients: [webClient] });
    const result = await createChannelSearch({
      client: missingClient,
      searchKey: '',
    }).searchChannels('alpha');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('auth');
      expect(result.error.code).toBe('MISSING_SEARCH_KEY');
    }
    expect(missing.calls).toHaveLength(0);
  });

  it('requests continuation pages with the previous token', async () => {
    const { http, calls } = createFakeHttp(() => response(200, JSON.stringify(payload)));
    const client = new InnertubeClient({ http, clients: [webClient] });
    const search = createChannelSearch({ client });
    const result = await search.searchChannelsPage('alpha', 'old-token', {
      hl: 'zh-CN',
      gl: 'CN',
      timeoutMs: 5000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.continuation).toBe('next-token');
    expect(calls[0].init.timeoutMs).toBe(5000);
    expect(calls[0].init.body).toEqual({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20260101.00.00',
          hl: 'zh-CN',
          gl: 'CN',
        },
      },
      continuation: 'old-token',
    });
  });

  it('maps HTTP and JSON failures to typed errors', async () => {
    const httpError = createFakeHttp(() => response(503, 'unavailable'));
    const errorClient = new InnertubeClient({ http: httpError.http, clients: [webClient] });
    const errorResult = await createChannelSearch({ client: errorClient }).searchChannels('alpha');
    expect(errorResult.ok).toBe(false);
    if (!errorResult.ok) {
      expect(errorResult.error.kind).toBe('network');
      expect(errorResult.error.code).toBe('channel_search_http_status');
      expect(errorResult.error.details?.status).toBe(503);
    }

    const badJson = createFakeHttp(() => response(200, 'not json'));
    const badClient = new InnertubeClient({ http: badJson.http, clients: [webClient] });
    const parseResult = await createChannelSearch({ client: badClient }).searchChannels('alpha');
    expect(parseResult.ok).toBe(false);
    if (!parseResult.ok) {
      expect(parseResult.error.kind).toBe('parse');
      expect(parseResult.error.code).toBe('invalid_channel_search_json');
    }
  });
});
