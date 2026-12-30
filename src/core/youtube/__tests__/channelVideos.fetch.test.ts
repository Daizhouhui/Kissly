import { httpJson } from '../../http';
import {
  clearChannelVideoCache,
  fetchChannelPlaylistsPage,
  fetchChannelVideosPage,
  fetchPlaylistVideosPage,
  peekChannelVideoPage,
} from '../channelVideos';

jest.mock('../../http', () => ({
  BROWSER_HEADERS: {},
  httpJson: jest.fn(),
}));

const httpJsonMock = jest.mocked(httpJson);

function bodyAt(index: number): Record<string, unknown> {
  const init = httpJsonMock.mock.calls[index]?.[1];
  return (init?.body ?? {}) as Record<string, unknown>;
}

const CHANNEL_ID = 'UCaaaaaaaaaaaaaaaaaaaaaa';

function modernVideo(
  id: string,
  title: string,
  views: string,
  age: string,
  includeBadge = true,
): Record<string, unknown> {
  return {
    lockupViewModel: {
      contentId: id,
      metadata: {
        lockupMetadataViewModel: {
          title: { simpleText: title },
          metadata: {
            contentMetadataViewModel: {
              metadataRows: [
                { metadataParts: [{ text: { simpleText: views } }] },
                { metadataParts: [{ text: { simpleText: age } }] },
              ],
            },
          },
        },
      },
      contentImage: {
        thumbnailViewModel: {
          image: {
            sources: [
              { url: 'https://example.com/low.jpg' },
              { url: 'https://example.com/hi.jpg' },
            ],
          },
          ...(includeBadge
            ? {
                overlays: [
                  {
                    thumbnailBottomOverlayViewModel: {
                      badges: [{ thumbnailBadgeViewModel: { text: '12:34' } }],
                    },
                  },
                ],
              }
            : {}),
        },
      },
    },
  };
}

describe('youtube-data channel videos page fetching', () => {
  beforeEach(() => {
    httpJsonMock.mockReset();
    clearChannelVideoCache();
  });

  it('parses modern lockup renderers, sorts by published time and caches the page', async () => {
    const data = {
      contents: [
        modernVideo('vid-1', 'First video', '123K views', '3 days ago'),
        modernVideo('vid-2', 'Second video', '8 views', '1 week ago', false),
      ],
    };
    httpJsonMock.mockResolvedValue(data);

    const first = await fetchChannelVideosPage(CHANNEL_ID, { channelTitle: 'Chan' });
    expect(first.items).toHaveLength(2);
    expect(first.items[0]).toMatchObject({
      videoId: 'vid-1',
      title: 'First video',
      channelId: CHANNEL_ID,
      channelTitle: 'Chan',
      thumbnail: 'https://example.com/hi.jpg',
      duration: 754,
      viewCount: 123_000,
      isShort: false,
    });
    expect(first.items[1]).toMatchObject({ videoId: 'vid-2', viewCount: 8 });
    expect(first.items[1].duration).toBeUndefined();
    expect(first.items[1].published).toBeLessThan(first.items[0].published);
    expect(peekChannelVideoPage(CHANNEL_ID)).toEqual(first);

    const second = await fetchChannelVideosPage(CHANNEL_ID);
    expect(second).toEqual(first);
    expect(httpJsonMock).toHaveBeenCalledTimes(1);
  });

  it('posts the videos tab params for the first browse request and a continuation after that', async () => {
    httpJsonMock.mockResolvedValue({
      contents: [modernVideo('vid-1', 'First', '5 views', '1 hour ago')],
    });
    await fetchChannelVideosPage(CHANNEL_ID, { channelAvatar: 'https://example.com/avatar.jpg' });
    expect(bodyAt(0)).toMatchObject({
      context: { client: { clientName: 'WEB', hl: 'en', gl: 'US' } },
      browseId: CHANNEL_ID,
      params: 'EgZ2aWRlb3PyBgQKAjoA',
    });

    await fetchChannelVideosPage(CHANNEL_ID, { continuation: 'next-token' });
    expect(bodyAt(1)).toMatchObject({
      continuation: 'next-token',
    });
    expect(bodyAt(1).browseId).toBeUndefined();
  });

  it('parses legacy videoRenderer and playlistVideoRenderer items', async () => {
    const data = {
      contents: [
        {
          videoRenderer: {
            videoId: 'vid-3',
            title: { simpleText: 'Legacy video' },
            viewCountText: { simpleText: '1.2M views' },
            publishedTimeText: { simpleText: '2 hours ago' },
            lengthText: { simpleText: '5:09' },
            thumbnail: { thumbnails: [{ url: 'https://example.com/legacy.jpg' }] },
          },
        },
        {
          playlistVideoRenderer: {
            videoId: 'vid-4',
            title: { simpleText: 'Playlist item' },
            shortBylineText: {
              runs: [
                {
                  text: 'Byline',
                  navigationEndpoint: { browseEndpoint: { browseId: 'UCbyline' } },
                },
              ],
            },
            lengthText: { simpleText: '1:05' },
            thumbnail: { thumbnails: [{ url: 'https://example.com/pl.jpg' }] },
          },
        },
      ],
    };
    httpJsonMock.mockResolvedValue(data);
    const page = await fetchChannelVideosPage(CHANNEL_ID);
    const byId = new Map(page.items.map((item) => [item.videoId, item]));
    expect(byId.get('vid-3')).toMatchObject({
      title: 'Legacy video',
      viewCount: 1_200_000,
      duration: 309,
      thumbnail: 'https://example.com/legacy.jpg',
    });
    expect(byId.get('vid-4')).toMatchObject({
      channelId: 'UCbyline',
      channelTitle: 'Byline',
      duration: 65,
      thumbnail: 'https://example.com/pl.jpg',
    });
  });

  it('parses playlist pages without sorting by published time', async () => {
    const data = {
      contents: [
        modernVideo('pl-1', 'Old', '3 views', '1 year ago'),
        modernVideo('pl-2', 'New', '3 views', '2 months ago'),
      ],
    };
    httpJsonMock.mockResolvedValue(data);
    const page = await fetchPlaylistVideosPage('PLplaylist-1', { channelId: CHANNEL_ID });
    expect(page.items.map((item) => item.videoId)).toEqual(['pl-1', 'pl-2']);
    expect(bodyAt(0)).toMatchObject({ browseId: 'VLPLplaylist-1' });
  });

  it('parses channel playlists, excluding channel lockups', async () => {
    const data = {
      contents: [
        {
          lockupViewModel: {
            contentId: 'PLplaylist-1',
            metadata: {
              lockupMetadataViewModel: {
                title: { simpleText: 'Mix list' },
                metadata: {
                  contentMetadataViewModel: {
                    metadataRows: [{ metadataParts: [{ text: { simpleText: '24 videos' } }] }],
                  },
                },
              },
            },
            contentImage: {
              collectionThumbnailViewModel: {
                primaryThumbnail: {
                  thumbnailViewModel: {
                    image: { sources: [{ url: 'https://example.com/pl-thumb.jpg' }] },
                  },
                },
              },
            },
          },
        },
        {
          lockupViewModel: {
            contentId: CHANNEL_ID,
            metadata: { lockupMetadataViewModel: { title: { simpleText: 'Channel' } } },
          },
        },
      ],
    };
    httpJsonMock.mockResolvedValue(data);
    const page = await fetchChannelPlaylistsPage(CHANNEL_ID);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      playlistId: 'PLplaylist-1',
      title: 'Mix list',
      thumbnail: 'https://example.com/pl-thumb.jpg',
      videoCount: 24,
    });
    expect(bodyAt(0)).toMatchObject({
      browseId: CHANNEL_ID,
      params: 'EglwbGF5bGlzdHPyBgQKAkIA',
    });
  });

  it('parses CJK view-count suffixes, skips non-view rows and falls back to length text', async () => {
    const data = {
      contents: [
        {
          videoRenderer: {
            videoId: 'vid-5',
            title: { simpleText: 'CJK views' },
            shortViewCountText: { simpleText: '3.5万次观看' },
            publishedTimeText: { simpleText: '5 minutes ago' },
            lengthText: { simpleText: '3:05' },
            thumbnail: { thumbnails: [{ url: 'https://example.com/legacy2.jpg' }] },
          },
        },
        {
          lockupViewModel: {
            contentId: 'vid-6',
            metadata: {
              lockupMetadataViewModel: {
                title: { simpleText: 'Badge fallback' },
                metadata: {
                  contentMetadataViewModel: {
                    metadataRows: [
                      { metadataParts: [{ text: '12 comments' }] },
                      { metadataParts: [{ text: { simpleText: '4.2亿 views' } }] },
                    ],
                  },
                },
              },
            },
            contentImage: {
              thumbnailViewModel: {
                image: { sources: [{ url: 'https://example.com/x.jpg' }] },
                overlays: [
                  {
                    thumbnailBottomOverlayViewModel: {
                      badges: [{ thumbnailBadgeViewModel: { text: 'LIVE' } }],
                    },
                  },
                ],
              },
            },
          },
        },
        {
          playlistVideoRenderer: {
            videoId: 'vid-7',
            title: { simpleText: 'Bad playlist duration' },
            lengthText: { simpleText: 'long' },
          },
        },
      ],
    };
    httpJsonMock.mockResolvedValue(data);
    const page = await fetchChannelVideosPage(CHANNEL_ID);
    const byId = new Map(page.items.map((item) => [item.videoId, item]));
    expect(byId.get('vid-5')).toMatchObject({
      viewCount: 35_000,
      duration: 185,
      thumbnail: 'https://example.com/legacy2.jpg',
    });
    expect(byId.get('vid-6')).toMatchObject({ viewCount: 420_000_000 });
    expect(byId.get('vid-6')?.duration).toBeUndefined();
    expect(byId.get('vid-7')?.duration).toBeUndefined();
  });

  it('uses continuation bodies for playlist and playlist-tab continuation requests', async () => {
    httpJsonMock.mockResolvedValue({ contents: [] });
    await fetchPlaylistVideosPage('PLplaylist-1', { continuation: 'pl-cont' });
    expect(bodyAt(0)).toMatchObject({ continuation: 'pl-cont' });
    expect(bodyAt(0).browseId).toBeUndefined();

    await fetchChannelPlaylistsPage(CHANNEL_ID, { continuation: 'pl-next' });
    expect(bodyAt(1)).toMatchObject({ continuation: 'pl-next' });
    expect(bodyAt(1).browseId).toBeUndefined();
  });

  it('reads playlist video count from the overlay badge when metadata rows are absent', async () => {
    const data = {
      contents: [
        {
          lockupViewModel: {
            contentId: 'PLbadge-1',
            metadata: { lockupMetadataViewModel: { title: { simpleText: 'Badge list' } } },
            contentImage: {
              collectionThumbnailViewModel: {
                primaryThumbnail: {
                  thumbnailViewModel: {
                    overlays: [
                      {
                        thumbnailOverlayBadgeViewModel: {
                          thumbnailBadges: [{ thumbnailBadgeViewModel: { text: '12 videos' } }],
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      ],
    };
    httpJsonMock.mockResolvedValue(data);
    const page = await fetchChannelPlaylistsPage(CHANNEL_ID);
    expect(page.items[0]).toMatchObject({ playlistId: 'PLbadge-1', videoCount: 12 });
  });
});
