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

/**
 * 语义字阶（Trancy 对齐 · design spec §1.2/§1.3）。
 * 共享组件优先引用；业务屏逐步收敛，不修改既有 FONT_SIZE/FONT_WEIGHT 键名。
 */
export const TYPE_SCALE = {
  rowTitle: { fontSize: 16, fontWeight: FONT_WEIGHT.semibold, lineHeight: 22 },
  rowValue: { fontSize: 15, fontWeight: FONT_WEIGHT.regular, lineHeight: 20 },
  rowDescription: { fontSize: 13, fontWeight: FONT_WEIGHT.regular, lineHeight: 18 },
  fieldLabel: { fontSize: 12, fontWeight: FONT_WEIGHT.bold, lineHeight: 18 },
  fieldHelper: { fontSize: 12, fontWeight: FONT_WEIGHT.regular, lineHeight: 18 },
  fieldInput: { fontSize: 15, fontWeight: FONT_WEIGHT.regular, lineHeight: 20 },
  emptyTitle: { fontSize: 16, fontWeight: FONT_WEIGHT.semibold, lineHeight: 22 },
  emptyBody: { fontSize: 14, fontWeight: FONT_WEIGHT.regular, lineHeight: 20 },
  /** 统计/概览大数字（主档），搭配 `fontVariant: ['tabular-nums']` 使用。 */
  statNumber: { fontSize: 32, fontWeight: FONT_WEIGHT.heavy, lineHeight: 38 },
  /** 统计/概览大数字（次档），搭配 `fontVariant: ['tabular-nums']` 使用。 */
  statNumberSmall: { fontSize: 24, fontWeight: FONT_WEIGHT.heavy, lineHeight: 28 },
  /** Alert 弹窗标题。 */
  alertTitle: { fontSize: 17, fontWeight: FONT_WEIGHT.heavy, lineHeight: 24, letterSpacing: -0.2 },
  /** Alert 弹窗按钮文案。 */
  alertButton: { fontSize: 14, fontWeight: FONT_WEIGHT.bold, lineHeight: 20 },
} as const;

export type TypeScaleToken = keyof typeof TYPE_SCALE;

export const LINE_HEIGHT = {
  tight: 1.2,
  normal: 1.4,
  relaxed: 1.6,
} as const;

export const DURATION = {
  instant: 80,
  fast: 140,
  normal: 220,
  /** 装饰层交叉淡入等通用慢档；UI 动效预算 ≤300ms（RULES §2）。 */
  slow: 280,
  sheet: 280,
} as const;

/**
 * 缓动曲线参数（RN `Easing.bezier(x1, y1, x2, y2)` 可消费形式）。
 * foundation 保持纯逻辑、不引入 react-native 运行时；由 UI 层（useTheme）
 * 据此构造 `EasingFunction`，避免各处手写近似 cubic-bezier。
 */
export type EasingCurve = readonly [number, number, number, number];

export const EASING: Record<'enter' | 'move' | 'sheet', EasingCurve> = {
  /** 入场/离场：强 ease-out，UI 首选曲线。 */
  enter: [0.23, 1, 0.32, 1],
  /** 屏上位移 / 形态变化：ease-in-out。 */
  move: [0.77, 0, 0.175, 1],
  /** Sheet / 弹层：iOS 风格曲线。 */
  sheet: [0.32, 0.72, 0, 1],
};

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
