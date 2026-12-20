import { Platform, ViewStyle } from 'react-native';

/**
 * One radius language for the whole app.
 *
 * `pill` is a shape token, not a fifth visual tier: it is reserved for
 * avatars, round icon buttons, switch tracks and progress rails where a
 * circular geometry is part of the control.
 */
export const RADIUS = {
  modal: 28,
  card: 18,
  control: 13,
  badge: 8,
  pill: 999,
} as const;

export type RadiusToken = keyof typeof RADIUS;

/**
 * iOS gets the native continuous-curvature corner. Android and web keep the
 * same numeric radius with the platform's circular rounding, which preserves
 * performance, clipping and shadows.
 */
export const CONTINUOUS_CORNER: ViewStyle =
  Platform.OS === 'ios' ? { borderCurve: 'continuous' } : {};

export const RIPPLE = {
  /** 浅色界面：灰色水波纹（黑色半透明） */
  surfaceLight: 'rgba(0,0,0,0.09)',
  /** 深色界面：浅色水波纹（白色半透明） */
  surfaceDark: 'rgba(255,255,255,0.16)',
  /** 彩色实心按钮上：浅色水波纹 */
  onColor: 'rgba(255,255,255,0.20)',
  /** 扩散到全尺寸的时长（长按时保持完整波纹，松手后淡出） */
  duration: 340,
  /** 松手后的淡出时长 */
  fadeDuration: 200,
} as const;

/**
 * Concentric inner radius: only use this when the inner surface is uniformly
 * inset and shares the same corner centre as the outer surface.
 */
export function innerRadius(outer: number, padding: number) {
  return Math.max(0, outer - padding);
}

export function radiusValue(value: number | RadiusToken) {
  return typeof value === 'number' ? value : RADIUS[value];
}
