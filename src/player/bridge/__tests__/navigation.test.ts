import {
  allowedWatchHost,
  classifyWatchUrl,
  isOpenableExternalUrl,
  watchRecoveryUrlFor,
  watchUrlFor,
} from '../navigation';

describe('bridge navigation: classifyWatchUrl', () => {
  const cases: Array<[string, ReturnType<typeof classifyWatchUrl>]> = [
    ['https://m.youtube.com/watch?v=abc', 'youtube'],
    ['https://www.youtube.com/watch?v=abc', 'youtube'],
    ['https://youtube.com/watch?v=abc', 'youtube'],
    ['https://music.youtube.com/watch?v=abc', 'youtube'],
    ['https://youtu.be/abc', 'youtube'],
    ['https://accounts.google.com/ServiceLogin', 'google-signin'],
    ['https://consent.youtube.com/m?continue=x', 'youtube'],
    ['https://www.google.com/search?q=x', 'google-signin'],
    ['https://example.com/article', 'external'],
    ['https://www.youtube.com/redirect?q=https%3A%2F%2Fexample.com%2Fa', 'external'],
    ['https://www.youtube.com/redirect?q=https%3A%2F%2Fm.youtube.com%2Fwatch%3Fv%3Dabc', 'youtube'],
    ['https://www.youtube.com/redirect', 'block'],
    ['https://googleads.g.doubleclick.net/pagead', 'block'],
    ['https://pagead2.googlesyndication.com/pagead', 'block'],
    ['mailto:someone@example.com', 'external'],
    ['tel:+123456', 'external'],
    ['javascript:alert(1)', 'block'],
    ['kissly://settings', 'block'],
    ['not a url', 'block'],
    ['', 'block'],
  ];

  it.each(cases)('classifies %s as %s', (url, expected) => {
    expect(classifyWatchUrl(url)).toBe(expected);
  });
});

describe('bridge navigation: host helpers', () => {
  it('allows only https watch hosts', () => {
    expect(allowedWatchHost('https://m.youtube.com/watch?v=abc')).toBe('m.youtube.com');
    expect(allowedWatchHost('https://www.youtube.com/watch?v=abc')).toBe('www.youtube.com');
    expect(allowedWatchHost('http://m.youtube.com/watch?v=abc')).toBe('');
    expect(allowedWatchHost('https://evil.com/watch?v=abc')).toBe('');
    expect(allowedWatchHost('https://m.youtube.com.evil.com/watch')).toBe('');
    expect(allowedWatchHost('')).toBe('');
  });

  it('builds watch and recovery URLs', () => {
    expect(watchUrlFor('abc')).toBe('https://m.youtube.com/watch?v=abc&hl=zh-CN&autoplay=0');
    expect(watchUrlFor('a b')).toContain('v=a%20b');
    expect(watchRecoveryUrlFor('abc', 42.9, 3)).toBe(
      'https://m.youtube.com/watch?v=abc&hl=zh-CN&autoplay=0&t=42s&kiss_seek=3',
    );
    expect(watchRecoveryUrlFor('abc', -5, 1)).toContain('t=0s');
  });
});

describe('bridge navigation: isOpenableExternalUrl（C-08 外链白名单）', () => {
  const openable: string[] = [
    'https://example.com/article',
    'mailto:someone@example.com',
    'tel:+123456',
    'sms:+123456',
  ];
  const blocked: Array<[string, string]> = [
    ['https://www.youtube.com/watch?v=abc', '内部 YouTube 链接留在 WebView'],
    ['https://accounts.google.com/ServiceLogin', 'Google 登录留在 WebView'],
    ['https://googleads.g.doubleclick.net/pagead', '广告域名拦截'],
    ['https://pagead2.googlesyndication.com/pagead', '广告域名拦截'],
    ['javascript:alert(1)', 'javascript scheme 拦截'],
    ['kissly://settings', '内部 deep link 不走 openExternal'],
    ['not a url', '非法 URL 拦截'],
    ['', '空 URL 拦截'],
  ];

  it.each(openable)('allows the external scheme/host %s', (url) => {
    expect(isOpenableExternalUrl(url)).toBe(true);
  });

  it.each(blocked)('blocks %s (%s)', (url) => {
    expect(isOpenableExternalUrl(url)).toBe(false);
  });
});
