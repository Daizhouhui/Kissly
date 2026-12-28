import { fontWeightFor } from '../../src/core/subtitleWeights';
import { subtitleTextMetrics } from '../../src/core/subtitleTypography';

const base = (patch: Partial<Parameters<typeof subtitleTextMetrics>[0]> = {}) => ({
  surface: 'portrait' as const,
  line: 'original' as const,
  mode: 'bilingual' as const,
  baseSize: 20,
  weight: 'medium' as const,
  ...patch,
});

describe('subtitleTextMetrics（锁定公式，从 legacy scripts/test-subtitle-typography.mjs 迁入）', () => {
  it('竖屏与精听使用同一公式', () => {
    const portrait20 = subtitleTextMetrics(base({ surface: 'portrait' }));
    const listening20 = subtitleTextMetrics(base({ surface: 'listening' }));
    expect(portrait20).toEqual(listening20);
    expect(portrait20.fontSize).toBe(20);
    expect(portrait20.lineHeight).toBe(28);
    expect(portrait20.fontWeight).toBe('600');
  });

  it('精听不再隐藏 +4', () => {
    expect(subtitleTextMetrics(base({ surface: 'listening', baseSize: 20 })).fontSize).toBe(20);
    expect(subtitleTextMetrics(base({ surface: 'listening', baseSize: 30 })).fontSize).toBe(30);
  });

  it('竖屏译文双语模式 -3，仅译文模式全字号', () => {
    expect(subtitleTextMetrics(base({ line: 'translation' })).fontSize).toBe(17);
    expect(subtitleTextMetrics(base({ line: 'translation' })).lineHeight).toBe(25);
    expect(subtitleTextMetrics(base({ line: 'translation', mode: 'translation' })).fontSize).toBe(
      20,
    );
    expect(subtitleTextMetrics(base({ line: 'translation', mode: 'translation' })).lineHeight).toBe(
      30,
    );
  });

  it('横屏译文双语模式 -5，行高走字体自然行高', () => {
    const landscape = subtitleTextMetrics(base({ surface: 'landscape', baseSize: 24 }));
    expect(landscape.fontSize).toBe(24);
    expect(landscape.lineHeight).toBeUndefined();
    expect(
      subtitleTextMetrics(base({ surface: 'landscape', line: 'translation', baseSize: 24 }))
        .fontSize,
    ).toBe(19);
    expect(
      subtitleTextMetrics(
        base({ surface: 'landscape', line: 'translation', mode: 'translation', baseSize: 24 }),
      ).fontSize,
    ).toBe(24);
  });

  it('预览缩放只改字号，比例保持', () => {
    const scaled = subtitleTextMetrics(base({ surface: 'landscape', baseSize: 24, scale: 0.4 }));
    expect(scaled.fontSize).toBe(9.6);
    expect(scaled.lineHeight).toBeUndefined();
  });

  it('五档字重映射到统一数字刻度', () => {
    expect(fontWeightFor('regular')).toBe('400');
    expect(fontWeightFor('normal')).toBe('500');
    expect(fontWeightFor('medium')).toBe('600');
    expect(fontWeightFor('bold')).toBe('700');
    expect(fontWeightFor('heavy')).toBe('800');
  });
});
