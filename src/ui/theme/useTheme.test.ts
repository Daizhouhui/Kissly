import { buildAppTheme, withAlpha } from './useTheme';
import { contrastRatio, meetsContrastAA, parseHexColor } from './contrast';

describe('app theme', () => {
  it('builds semantic colors and motion tokens for both modes', () => {
    const light = buildAppTheme('light', 'blue', 'subtle');
    const dark = buildAppTheme('dark', 'blue', 'subtle');
    expect(light.colors.primarySoft).toContain('rgba(');
    expect(light.colors.dangerSoft).toContain('rgba(');
    expect(light.colors.pressed).toContain('rgba(');
    expect(light.shadows.floating).toContain('rgba(');
    expect(dark.shadows.floating).not.toBe(light.shadows.floating);
    expect(light.motion.press).toBeLessThanOrEqual(light.motion.enter);
    expect(light.motion.enter).toBeLessThanOrEqual(light.motion.sheet);
    expect(light.motion.sheet).toBeLessThanOrEqual(320);
  });

  it('keeps text and control colors at WCAG AA contrast', () => {
    const accents = ['blue', 'violet', 'red', 'amber', 'teal', 'rose', 'olive', 'cocoa'] as const;
    for (const mode of ['light', 'dark'] as const) {
      for (const accent of accents) {
        const { colors } = buildAppTheme(mode, accent, 'subtle');
        expect(meetsContrastAA(colors.text, colors.background)).toBe(true);
        expect(meetsContrastAA(colors.text, colors.card)).toBe(true);
        expect(meetsContrastAA(colors.textSecondary, colors.card)).toBe(true);
        expect(meetsContrastAA(colors.textMuted, colors.card)).toBe(true);
        expect(meetsContrastAA(colors.primary, colors.card)).toBe(true);
        expect(meetsContrastAA(colors.onPrimary, colors.primary)).toBe(true);
        expect(meetsContrastAA(colors.danger, colors.card)).toBe(true);
        expect(meetsContrastAA(colors.success, colors.card)).toBe(true);
        expect(meetsContrastAA(colors.warning, colors.card)).toBe(true);
        expect(contrastRatio(colors.primary, colors.card)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('clamps alpha values', () => {
    expect(withAlpha('#0E7490', 2)).toBe('rgba(14,116,144,1)');
    expect(withAlpha('#0E7490', -1)).toBe('rgba(14,116,144,0)');
    expect(withAlpha('rgba(10, 20, 30, 0.5)', 0.25)).toBe('rgba(10,20,30,0.25)');
    expect(withAlpha('transparent', 0.5)).toBe('transparent');
  });

  it('parses 6-digit and 8-digit hex colors, ignoring alpha on the latter', () => {
    expect(parseHexColor('#0E7490')).toEqual([14, 116, 144]);
    expect(parseHexColor('#0E749080')).toEqual([14, 116, 144]);
    expect(parseHexColor('transparent')).toBeNull();
    expect(parseHexColor('#12345')).toBeNull();
  });
});
