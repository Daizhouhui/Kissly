import {
  addSubscriptionHref,
  channelHref,
  favoritesHref,
  parseChannelParams,
  parseFavoritesTab,
  parsePlayerParams,
  playerHref,
  settingsHref,
} from './routes';

describe('route param contracts', () => {
  it('parses valid player params', () => {
    expect(
      parsePlayerParams({
        videoId: 'dQw4w9WgXcQ',
        title: 'Title',
        author: 'Author',
        startAt: '12.5',
        poster: 'https://img',
      }),
    ).toEqual({
      videoId: 'dQw4w9WgXcQ',
      title: 'Title',
      author: 'Author',
      startAt: '12.5',
      poster: 'https://img',
    });
  });

  it('rejects missing or invalid videoId and ignores invalid startAt', () => {
    expect(parsePlayerParams({})).toBeNull();
    expect(parsePlayerParams({ videoId: 'bad id' })).toBeNull();
    expect(parsePlayerParams({ videoId: 'dQw4w9WgXcQ', startAt: 'abc' })).toEqual({
      videoId: 'dQw4w9WgXcQ',
    });
  });

  it('parses channel params and requires channelId', () => {
    expect(parseChannelParams({ channelId: 'UC123', title: 'Chan' })).toEqual({
      channelId: 'UC123',
      title: 'Chan',
    });
    expect(parseChannelParams({ title: 'Chan' })).toBeNull();
  });

  it('normalizes favorites tab', () => {
    expect(parseFavoritesTab('sentence')).toBe('sentence');
    expect(parseFavoritesTab('video')).toBe('video');
    expect(parseFavoritesTab('other')).toBe('video');
    expect(parseFavoritesTab(undefined)).toBe('video');
  });

  it('builds hrefs', () => {
    expect(playerHref({ videoId: 'dQw4w9WgXcQ', title: 'A B' })).toBe(
      '/player?videoId=dQw4w9WgXcQ&title=A+B',
    );
    expect(channelHref({ channelId: 'UC1', handle: '@x' })).toBe(
      '/channel?channelId=UC1&handle=%40x',
    );
    expect(addSubscriptionHref('  learn ')).toBe('/add-subscription?q=learn');
    expect(addSubscriptionHref('')).toBe('/add-subscription');
    expect(favoritesHref('sentence')).toBe('/favorites?tab=sentence');
    expect(favoritesHref()).toBe('/favorites');
    expect(settingsHref('search')).toBe('/settings/search');
  });
});
