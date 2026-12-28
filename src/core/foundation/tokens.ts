export const RADIUS = {
  modal: 28,
  card: 18,
  control: 13,
  badge: 8,
  pill: 999,
} as const;

export type RadiusToken = keyof typeof RADIUS;

export const SPACING_UNIT = 4;

export const SPACING = {
  none: 0,
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const FONT_SIZE = {
  caption: 11,
  small: 12,
  body: 14,
  callout: 15,
  title: 17,
  headline: 20,
  display: 24,
  hero: 30,
} as const;

export const FONT_WEIGHT = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  heavy: '800',
} as const;

export const LINE_HEIGHT = {
  tight: 1.2,
  normal: 1.4,
  relaxed: 1.6,
} as const;

export const DURATION = {
  instant: 80,
  fast: 140,
  normal: 220,
  slow: 320,
  sheet: 280,
} as const;

export const EASING = {
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  decelerate: 'cubic-bezier(0, 0, 0.2, 1)',
  accelerate: 'cubic-bezier(0.4, 0, 1, 1)',
} as const;

export const TOUCH_TARGET = {
  minimum: 44,
  comfortable: 48,
} as const;

export const BREAKPOINT = {
  compact: 0,
  medium: 600,
  expanded: 900,
} as const;

export const Z_INDEX = {
  base: 0,
  content: 1,
  overlay: 10,
  sheet: 20,
  toast: 30,
  modal: 40,
} as const;

export const OPACITY = {
  disabled: 0.4,
  muted: 0.6,
  scrim: 0.5,
} as const;

export function space(units: number): number {
  return units * SPACING_UNIT;
}
