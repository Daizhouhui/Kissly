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
  /** 扩散到全尺寸的最长时长（小按钮/图标会按尺寸进一步缩短） */
  duration: 140,
  /** 小按钮/图标的最短扩散时长 */
  minDuration: 80,
  /** 松手后的淡出时长（松手立即开始，不再等待扩散完成） */
  fadeDuration: 80,
  /** 按住后先观察是否在滑动，稳定按住这么久才显示水波纹。
   *  动效重构后压到 24ms：只用于过滤列表滑动，不再让手指感到"按下没反应"。 */
  pressDelay: 24,
  /** 触点位移超过该值即判定为滑动：不触发水波纹，已触发则立即收起 */
  moveSlop: 8,
  /** 高度不超过该值的按钮/胶囊视为小控件：波纹固定在中心扩散，避免边缘被裁 */
  compactHeight: 56,
  /** 大卡片上波纹圆心离边缘的最小内缩距离 */
  edgeInset: 12,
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
