import {
  SUBTITLE_COLORS,
  createOnVideoTheme,
  createPlayerTheme,
  subtitleColorInTranscript,
} from '../theme';

describe('player theme', () => {
  it('builds light and dark palettes from the app token system', () => {
    const dark = createPlayerTheme('dark', 'blue');
    const light = createPlayerTheme('light', 'blue');
    expect(dark.dark).toBe(true);
    expect(light.dark).toBe(false);
    expect(dark.colors.background).not.toBe(light.colors.background);
    expect(dark.colors.text).not.toBe(light.colors.text);
    expect(dark.colors.primary).not.toBe(light.colors.primary);
    expect(createPlayerTheme('dark', 'blue')).toBe(dark);
  });

  it('follows the selected accent preset', () => {
    const blue = createPlayerTheme('dark', 'blue');
    const rose = createPlayerTheme('dark', 'rose');
    expect(blue.colors.primary).not.toBe(rose.colors.primary);
    expect(blue.accent).toBe('blue');
    expect(rose.accent).toBe('rose');
  });

  it('keeps on-video chrome dark and legible in light mode', () => {
    const light = createPlayerTheme('light', 'blue');
    const onVideo = createOnVideoTheme(light);
    expect(onVideo.dark).toBe(true);
    expect(onVideo.colors.text).toBe('#FFFFFF');
    expect(onVideo.colors.background).toBe('#000000');
    expect(onVideo.colors.primary).toBe(light.onVideo.primary);
    expect(onVideo.colors.glass).toBe(light.onVideo.glass);
  });

  it('maps subtitle colors for video and transcript contexts', () => {
    const light = createPlayerTheme('light', 'blue');
    expect(SUBTITLE_COLORS.white).toBe('#FFFFFF');
    expect(SUBTITLE_COLORS.auto).toBe('#FFFFFF');
    expect(subtitleColorInTranscript('auto', light.colors)).toBe(light.colors.text);
    expect(subtitleColorInTranscript('white', light.colors)).toBe(light.colors.text);
    expect(subtitleColorInTranscript('yellow', light.colors)).toBe(light.colors.warning);
    expect(subtitleColorInTranscript('mint', light.colors)).toBe(light.colors.success);
    expect(subtitleColorInTranscript('cyan', light.colors)).toBe(light.colors.primary);
    expect(subtitleColorInTranscript('pink', light.colors)).toBe(light.colors.danger);
  });
});
