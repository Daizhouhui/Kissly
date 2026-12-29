import { buildAppTheme } from './useTheme';
import { contrastRatio, meetsContrastAA, parseHexColor, relativeLuminance } from './contrast';

/**
 * B-12 对比度边界断言。
 * 正文/实心底文字 ≥4.5:1，大字/UI 组件 ≥3:1；tertiary（textMuted）为占位/元数据色，
 * 仍需守住 AA 下限并登记裕度；学习紫徽章（实心底 + 软底文字）两套模式均需达标。
 */
const ACCENTS = ['blue', 'violet', 'red', 'amber', 'teal', 'rose', 'olive', 'cocoa'] as const;

describe('contrast boundary tokens (B-12)', () => {
  it('learning accent badge meets AA on solid purple and soft pill both modes', () => {
    for (const mode of ['light', 'dark'] as const) {
      for (const accent of ACCENTS) {
        const { colors } = buildAppTheme(mode, accent, 'subtle');
        // 紫色实心底上的前景文字
        expect(meetsContrastAA(colors.onAccentLearning, colors.accentLearning)).toBe(true);
        // 软紫底上的紫色文字（tag pill / AI 徽章）
        expect(meetsContrastAA(colors.accentLearning, colors.accentLearningSoft)).toBe(true);
      }
    }
  });

  it('keeps tertiary (textMuted) at or above the AA lower bound with recorded margin', () => {
    for (const mode of ['light', 'dark'] as const) {
      const { colors } = buildAppTheme(mode, 'blue', 'subtle');
      const ratio = contrastRatio(colors.textMuted, colors.card);
      // 4.5:1 为正文 AA 下限；tertiary 仅承载占位/元数据，不用于关键信息。
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(meetsContrastAA(colors.textMuted, colors.card)).toBe(true);
    }
  });

  it('exposes the 3:1 threshold for large text and UI components', () => {
    // 大字 / UI 组件门槛 3:1，低于正文 4.5:1（#828282 对白底 ≈3.84:1）
    expect(meetsContrastAA('#828282', '#FFFFFF', true)).toBe(true);
    expect(meetsContrastAA('#828282', '#FFFFFF', false)).toBe(false);
  });

  it('contrast helper is symmetric and ignores invalid colors', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 0);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
    expect(parseHexColor('#123456')).toEqual([0x12, 0x34, 0x56]);
    expect(parseHexColor('not-a-color')).toBeNull();
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 6);
  });
});
