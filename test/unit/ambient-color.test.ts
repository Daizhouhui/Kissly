import {
  AMBIENT_MAX_CHROMA,
  AMBIENT_TOP_LIGHTNESS,
  buildAmbientGradient,
  clampAmbientChroma,
  hexToOklch,
  oklchToHex,
  pickDominantTint,
  rgbToOklch,
  type RgbColor,
} from '../../src/core/foundation/ambient-color';
import { getAmbientGradient } from '../../src/core/foundation/theme-base';

const MAGENTA: RgbColor = { r: 194, g: 24, b: 91 };
const BLUE: RgbColor = { r: 30, g: 111, b: 255 };
const GRAY: RgbColor = { r: 128, g: 128, b: 128 };
const WHITE: RgbColor = { r: 250, g: 250, b: 250 };
const BLACK: RgbColor = { r: 8, g: 8, b: 8 };

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

describe('ambient-color（§7 静态兜底与钳制）', () => {
  it('无 tint 时输出与静态玫瑰兜底完全一致（theme-base 签名保持）', () => {
    expect(buildAmbientGradient('light', 'soft')).toEqual({
      top: '#F4D8DC',
      mid: '#F5EDEF',
      base: '#F5F5FA',
      heightRatio: 0.6,
    });
    expect(buildAmbientGradient('light', 'strong')).toEqual({
      top: '#F2D0D9',
      mid: '#F5E7EC',
      base: '#F5F5FA',
      heightRatio: 0.68,
    });
    expect(buildAmbientGradient('dark', 'soft')).toEqual({
      top: '#1C1618',
      mid: '#141113',
      base: '#110F10',
      heightRatio: 0.58,
    });
    expect(buildAmbientGradient('dark', 'strong')).toEqual({
      top: '#221A1C',
      mid: '#171315',
      base: '#110F10',
      heightRatio: 0.64,
    });
    expect(getAmbientGradient('dark', 'strong')).toEqual(buildAmbientGradient('dark', 'strong'));
    expect(getAmbientGradient('light')).toEqual(buildAmbientGradient('light', 'soft'));
  });

  it('非法 tint 回退静态兜底', () => {
    expect(buildAmbientGradient('light', 'soft', { hueDeg: Number.NaN, chroma: 0.1 })).toEqual(
      buildAmbientGradient('light', 'soft'),
    );
    expect(buildAmbientGradient('dark', 'soft', { hueDeg: 30, chroma: Number.NaN })).toEqual(
      buildAmbientGradient('dark', 'soft'),
    );
    expect(buildAmbientGradient('light', 'soft', null)).toEqual(
      buildAmbientGradient('light', 'soft'),
    );
  });

  it('浅色氛围面：亮度 ≥0.92、色度 ≤0.07，并保留源 hue', () => {
    const tint = { hueDeg: 260, chroma: 0.2 };
    const gradient = buildAmbientGradient('light', 'soft', tint);
    const top = hexToOklch(gradient.top);
    const mid = hexToOklch(gradient.mid);
    expect(top.l).toBeGreaterThanOrEqual(AMBIENT_TOP_LIGHTNESS.light - 0.005);
    expect(top.l).toBeGreaterThanOrEqual(0.915);
    expect(top.c).toBeLessThanOrEqual(AMBIENT_MAX_CHROMA.light);
    expect(mid.c).toBeLessThanOrEqual(top.c);
    expect(mid.l).toBeGreaterThan(top.l);
    expect(hueDistance((top.h * 180) / Math.PI, 260)).toBeLessThan(6);
    expect(gradient.base).toBe('#F5F5FA');
  });

  it('深色氛围面：亮度 ≤0.22、色度 ≤0.05', () => {
    const gradient = buildAmbientGradient('dark', 'strong', { hueDeg: 30, chroma: 0.3 });
    const top = hexToOklch(gradient.top);
    const mid = hexToOklch(gradient.mid);
    expect(top.l).toBeLessThanOrEqual(AMBIENT_TOP_LIGHTNESS.dark + 0.005);
    expect(top.l).toBeLessThanOrEqual(0.225);
    expect(top.c).toBeLessThanOrEqual(AMBIENT_MAX_CHROMA.dark);
    expect(mid.l).toBeLessThanOrEqual(top.l);
    expect(gradient.base).toBe('#110F10');
    expect(gradient.heightRatio).toBe(0.64);
  });

  it('色度钳制：强模式 > 弱模式，且始终落在 [minC, maxC]', () => {
    const soft = clampAmbientChroma('light', 'soft', 0.12);
    const strong = clampAmbientChroma('light', 'strong', 0.12);
    expect(soft).toBeGreaterThan(0);
    expect(strong).toBeGreaterThan(soft);
    expect(strong).toBeLessThanOrEqual(AMBIENT_MAX_CHROMA.light);
    // 极低色度不塌成灰
    expect(clampAmbientChroma('light', 'soft', 0.001)).toBeCloseTo(0.02, 5);
    expect(clampAmbientChroma('dark', 'soft', 0.001)).toBeCloseTo(0.008, 5);
    // 超过满色度不再增长
    expect(clampAmbientChroma('light', 'strong', 0.9)).toBeCloseTo(0.07, 5);
  });

  it('hue 归一化：负 hue 与 >360 的 hue 等价', () => {
    const a = buildAmbientGradient('light', 'soft', { hueDeg: 20, chroma: 0.1 });
    const b = buildAmbientGradient('light', 'soft', { hueDeg: 380, chroma: 0.1 });
    const c = buildAmbientGradient('light', 'soft', { hueDeg: -340, chroma: 0.1 });
    expect(b.top).toBe(a.top);
    expect(c.top).toBe(a.top);
  });

  it('OKLCH 往返转换稳定', () => {
    const oklch = hexToOklch('#7230D2');
    const hex = oklchToHex(oklch);
    expect(hex).toBe('#7230D2');
    const rgb = rgbToOklch({ r: 114, g: 48, b: 210 });
    expect(rgb.l).toBeCloseTo(oklch.l, 2);
    expect(rgb.c).toBeCloseTo(oklch.c, 2);
  });
});

describe('ambient-color（封面取色 pickDominantTint）', () => {
  it('空白输入或无彩色样本 → null（回退静态）', () => {
    expect(pickDominantTint([])).toBeNull();
    expect(pickDominantTint([GRAY, WHITE, BLACK])).toBeNull();
  });

  it('洋红样本给出洋红 hue 与中高色度', () => {
    const tint = pickDominantTint([MAGENTA, MAGENTA, MAGENTA]);
    expect(tint).not.toBeNull();
    expect(tint?.chroma).toBeGreaterThan(0.15);
    const expectedHue = hexToOklch('#C2185B');
    expect(hueDistance(tint?.hueDeg ?? 0, (expectedHue.h * 180) / Math.PI)).toBeLessThan(3);
  });

  it('蓝灰混合时优先高色度中亮度样本（蓝色胜出）', () => {
    const blocks: RgbColor[] = [];
    for (let i = 0; i < 12; i++) blocks.push(GRAY);
    blocks.push(BLUE, BLUE, BLUE, WHITE);
    const tint = pickDominantTint(blocks);
    expect(tint).not.toBeNull();
    const expectedHue = ((hexToOklch('#1E6FFF').h * 180) / Math.PI + 360) % 360;
    expect(hueDistance(tint?.hueDeg ?? 0, expectedHue)).toBeLessThan(4);
    expect(tint?.chroma).toBeGreaterThan(0.15);
  });

  it('全部为极暗/极亮样本时阈值过滤掉 → null', () => {
    expect(pickDominantTint([BLACK, BLACK, WHITE])).toBeNull();
  });

  it('取色结果输入 buildAmbientGradient 后仍满足钳制', () => {
    const tint = pickDominantTint([{ r: 0, g: 120, b: 255 }]);
    expect(tint).not.toBeNull();
    const light = hexToOklch(buildAmbientGradient('light', 'strong', tint).top);
    const dark = hexToOklch(buildAmbientGradient('dark', 'strong', tint).top);
    expect(light.l).toBeGreaterThanOrEqual(0.915);
    expect(light.c).toBeLessThanOrEqual(0.07);
    expect(dark.l).toBeLessThanOrEqual(0.225);
    expect(dark.c).toBeLessThanOrEqual(0.05);
  });
});
