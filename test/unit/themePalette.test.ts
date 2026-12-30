import { DARK_COLORS, LIGHT_COLORS } from '../../src/core/foundation';
import { meetsContrastAA } from '../../src/ui/theme/contrast';
import { THEME_ACCENTS, getThemeColors, normalizeThemeAccent } from '../../src/themePalette';

describe('themePalette 状态色同源（E1）', () => {
  it('danger/success/warning 与 foundation 主题板单一同源', () => {
    const light = getThemeColors('light', 'blue');
    const dark = getThemeColors('dark', 'blue');

    expect(light.danger).toBe(LIGHT_COLORS.danger);
    expect(light.success).toBe(LIGHT_COLORS.success);
    expect(light.warning).toBe(LIGHT_COLORS.warning);
    expect(dark.danger).toBe(DARK_COLORS.danger);
    expect(dark.success).toBe(DARK_COLORS.success);
    expect(dark.warning).toBe(DARK_COLORS.warning);
  });

  it('状态色在卡面背景上满足 WCAG AA（4.5:1）', () => {
    for (const mode of ['light', 'dark'] as const) {
      const colors = getThemeColors(mode, 'blue');
      for (const key of ['danger', 'success', 'warning'] as const) {
        expect(meetsContrastAA(colors[key], colors.card)).toBe(true);
      }
    }
  });

  it('保留兼容导出：8 个主题预设与旧 id 归一映射', () => {
    expect(THEME_ACCENTS).toHaveLength(8);
    expect(normalizeThemeAccent('youtube')).toBe('red');
    expect(normalizeThemeAccent('__unknown__')).toBe('blue');
  });
});
