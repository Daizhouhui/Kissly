import {
  isAllowedYoutubeProbeUrl,
  normalizeYoutubeAvatarUrl,
  upgradeYoutubeAvatarUrl,
} from './youtubeProbe';

describe('YouTube probe URL and avatar validation', () => {
  it('allows only HTTPS YouTube and Google-owned probe origins', () => {
    expect(isAllowedYoutubeProbeUrl('https://m.youtube.com/feed/channels')).toBe(true);
    expect(isAllowedYoutubeProbeUrl('https://accounts.google.com/signin')).toBe(true);
    expect(isAllowedYoutubeProbeUrl('http://youtube.com/feed/channels')).toBe(false);
    expect(isAllowedYoutubeProbeUrl('https://evil-youtube.com/feed/channels')).toBe(false);
  });

  it('only accepts avatar URLs from known Google image hosts', () => {
    expect(upgradeYoutubeAvatarUrl('https://yt3.ggpht.com/avatar=s88-c')).toBe(
      'https://yt3.ggpht.com/avatar=s400-c',
    );
    expect(normalizeYoutubeAvatarUrl('https://evil.example/avatar=s88-c')).toBe('');
  });
});
