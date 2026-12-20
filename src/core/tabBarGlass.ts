/**
 * iOS 26+ 悬浮液态玻璃底栏的纯策略与几何计算。
 * 原生 UIGlassEffect 与系统版本/构建 SDK 相关，这里只负责收口调用条件与拖动几何。
 */

export const LIQUID_TAB_BAR = {
  /** 悬浮胶囊高度（对照 Trancy 底部 Dock 实测约 61pt） */
  height: 62,
  /** 胶囊两侧离屏幕边缘的距离 */
  sideGap: 20,
  /** 胶囊距离底部安全区向上抬起的距离 */
  bottomSafeOffset: 12,
  /** 无底部安全区时的最小离底距离 */
  minBottom: 10,
  /** 胶囊内部四边留白 */
  innerPadding: 3.5,
  /** 选中透镜比单个 Tab 槽位额外宽出的尺寸（两端会被胶囊圆角裁切） */
  lensExtraWidth: 12,
  /** 拖动时透镜位于两槽位正中时的最大额外横向拉伸比例 */
  maxDragStretch: 0.055,
  /** 拖动时透镜纵向最大收缩比例 */
  maxDragSquash: 0.025,
} as const;

export type LiquidTabLayout = {
  barWidth: number;
  innerPadding: number;
  innerWidth: number;
  cellWidth: number;
  lensLeft: number;
  lensWidth: number;
  lensHeight: number;
};

export function canUseLiquidGlassTabBar(
  platform: string,
  liquidGlassAvailable: boolean,
  glassEffectApiAvailable: boolean
): boolean {
  return (
    platform === 'ios' &&
    liquidGlassAvailable === true &&
    glassEffectApiAvailable === true
  );
}

export function isLiquidGlassTabBarEnabled(
  available: boolean,
  preference: boolean | undefined
): boolean {
  return available === true && preference !== false;
}

function clampNumber(value: number, min: number, max: number): number {
  'worklet';
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(value, min), max);
}

export function computeLiquidTabLayout(
  barWidth: number,
  count = 4
): LiquidTabLayout {
  'worklet';
  const width = Math.max(0, barWidth);
  const tabCount = Math.max(1, Math.round(count));
  const padding = LIQUID_TAB_BAR.innerPadding;
  const innerWidth = Math.max(0, width - padding * 2);
  const cellWidth = innerWidth / tabCount;
  const lensWidth = cellWidth + LIQUID_TAB_BAR.lensExtraWidth;
  const lensHeight = Math.max(0, LIQUID_TAB_BAR.height - padding * 2);
  const lensLeft = padding + (cellWidth - lensWidth) / 2;
  return {
    barWidth: width,
    innerPadding: padding,
    innerWidth,
    cellWidth,
    lensLeft,
    lensWidth,
    lensHeight,
  };
}

/**
 * 手指横坐标 → 连续透镜进度（0 为第一个 Tab 中心，count-1 为最后一个 Tab 中心）。
 * 拖过相邻 Tab 中点前透镜停止在边缘，跟手且不会越界。
 */
export function tabProgressFromX(
  x: number,
  barWidth: number,
  count = 4
): number {
  'worklet';
  const layout = computeLiquidTabLayout(barWidth, count);
  if (layout.cellWidth <= 0) return 0;
  const raw =
    (x - layout.innerPadding) / layout.cellWidth - 0.5;
  return clampNumber(raw, 0, Math.max(0, Math.round(count) - 1));
}

export function tabIndexFromProgress(progress: number, count = 4): number {
  'worklet';
  const max = Math.max(0, Math.round(count) - 1);
  return Math.round(clampNumber(progress, 0, max));
}

export function tabIndexFromX(
  x: number,
  barWidth: number,
  count = 4
): number {
  'worklet';
  return tabIndexFromProgress(tabProgressFromX(x, barWidth, count), count);
}

/**
 * 透镜经过某个 Tab 时的强调程度（0~1）。
 * 正好位于该 Tab 中心时为 1，离开一个槽位后衰减到 0。
 */
export function tabTintAmount(progress: number, index: number): number {
  'worklet';
  return clampNumber(1 - Math.abs(progress - index), 0, 1);
}

/**
 * 透镜在相邻槽位之间拖动时的形变程度（0~1）。
 * 正好停在某个 Tab 中心时为 0；滑到两槽位正中时最大，像液态透镜在中间被拉长。
 * 仅由位置决定，手指停住时也会自然保持稳定形态，不会残留速度拉伸。
 */
export function lensDragStretch(progress: number): number {
  'worklet';
  const safeProgress = Number.isFinite(progress) ? progress : 0;
  const distance = Math.abs(safeProgress - Math.round(safeProgress));
  return clampNumber(distance * 2, 0, 1);
}