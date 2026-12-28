import {
  ALLOWED_YOUTUBE_PROBE_HOSTS,
  ANDROID_UA,
  CHANNEL_BRIDGE,
  IOS_UA,
  LOGIN_EARLY,
  LOGIN_URL,
  YOUTUBE_LOGIN_PROBE_URL,
  isAllowedYoutubeProbeUrl,
  shouldProbeYoutubeLogin,
} from '../loginProbe';

describe('youtube-data login probe URL whitelist (legacy oracle)', () => {
  it.each([
    ['https://m.youtube.com/feed/channels?hl=zh-CN', true],
    ['https://consent.youtube.com/m?continue=x', true],
    ['https://accounts.google.com/ServiceLogin?x=1', true],
    ['https://www.gstatic.com/logo.png', true],
    ['https://yt3.ggpht.com/avatar.jpg', true],
    ['about:blank', true],
    ['https://evil.example/?youtube.com', false],
    ['https://youtube.com.evil.example/', false],
    ['https://google.com.evil.example/', false],
    ['http://m.youtube.com/feed/channels', false],
    ['file:///etc/passwd', false],
    ['', false],
  ])('classifies %s as %s', (url, expected) => {
    expect(isAllowedYoutubeProbeUrl(url)).toBe(expected);
  });

  it('allows the probe entry URL and rejects arbitrary hosts', () => {
    expect(isAllowedYoutubeProbeUrl(YOUTUBE_LOGIN_PROBE_URL)).toBe(true);
    expect(isAllowedYoutubeProbeUrl('https://example.com/youtube.com')).toBe(false);
    expect(ALLOWED_YOUTUBE_PROBE_HOSTS).toContain('youtube.com');
  });
});

describe('youtube-data login probe path gating (legacy oracle)', () => {
  it.each([
    ['/', false],
    ['/video', false],
    ['/player', false],
    ['/settings/translation', false],
    ['/me', true],
    ['/me/', true],
    ['/(tabs)/me', true],
    ['/me?from=player', true],
    ['/player?next=/me', false],
  ])('classifies %s as %s', (pathname, expected) => {
    expect(shouldProbeYoutubeLogin(pathname)).toBe(expected);
  });
});

describe('youtube-data login probe script resources', () => {
  it('exposes the mobile user agents and login entry URL', () => {
    expect(ANDROID_UA).toContain('Android 14');
    expect(IOS_UA).toContain('iPhone');
    expect(LOGIN_URL).toBe('https://m.youtube.com/feed/channels?hl=zh-CN');
    expect(YOUTUBE_LOGIN_PROBE_URL).toBe(LOGIN_URL);
  });

  it('keeps the early webdriver override and channel bridge hooks', () => {
    expect(LOGIN_EARLY).toContain("Object.defineProperty(navigator, 'webdriver'");
    expect(LOGIN_EARLY).toContain('window.chrome');
    expect(CHANNEL_BRIDGE).toContain('window.__kissExtractChannels');
    expect(CHANNEL_BRIDGE).toContain('function detectLogin()');
    expect(CHANNEL_BRIDGE).toContain('window.ReactNativeWebView.postMessage');
    expect(CHANNEL_BRIDGE).toContain('window.ytInitialData');
  });
});
