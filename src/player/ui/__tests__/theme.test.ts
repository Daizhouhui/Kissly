import { Platform } from 'react-native';

import {
  SUBTITLE_FONT_VALUES,
  SUBTITLE_WEIGHT_TO_FONT_WEIGHT,
  SUBTITLE_WEIGHT_VALUES,
  subtitleFontFamily,
  subtitleFontWeight,
} from '../../../core/settings';
import {
  SUBTITLE_COLORS,
  SUBTITLE_FONT_FAMILY,
  SUBTITLE_FONT_WEIGHT,
  createOnVideoTheme,
  createPlayerTheme,
  subtitleColorInTranscript,
  subtitleFamily,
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

describe('subtitle appearance contract projection', () => {
  it('compat weight record and subtitleFontWeight agree with the contract weight map', () => {
    for (const weight of SUBTITLE_WEIGHT_VALUES) {
      expect(SUBTITLE_FONT_WEIGHT[weight]).toBe(SUBTITLE_WEIGHT_TO_FONT_WEIGHT[weight]);
      expect(subtitleFontWeight(weight)).toBe(SUBTITLE_WEIGHT_TO_FONT_WEIGHT[weight]);
    }
  });

  it('compat family record and subtitleFamily match the contract matrix for this platform', () => {
    const platform = Platform.OS === 'ios' ? 'ios' : 'android';
    for (const font of SUBTITLE_FONT_VALUES) {
      expect(SUBTITLE_FONT_FAMILY[font]).toBe(subtitleFontFamily(font, platform));
      expect(subtitleFamily(font)).toBe(subtitleFontFamily(font, platform));
    }
  });

  it('leaves unavailable families unresolved so RN falls back to the system font', () => {
    expect(subtitleFamily('rounded')).toBeUndefined();
    expect(subtitleFamily('geometric')).toBeUndefined();
  });
});
