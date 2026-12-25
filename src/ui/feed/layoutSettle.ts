/**
 * 首页布局切换（列表 / 网格 / 大图）的过渡参数。
 *
 * 现状与约束：
 * - 三种布局共用同一个单列 FlatList，切换时行数据整体换掉，可见行会重建。
 * - 给每个 cell 挂 Reanimated 的 layout / entering 会拖慢滚动（已实测回滚，见
 *   docs/performance-jank-diagnosis.md），所以这里**不碰布局属性**。
 * - 也不做遮罩、不从透明渐显：浅色主题下压暗会变成整屏泛白，透明渐显会让人
 *   觉得"点了一下，内容过一会儿才出来"。切换本身是即时的，卡片只是紧接着做一次
 *   很短的缩放收位，内容全程可见。
 *
 * 数值对齐 src/ui/motionSystem.ts 的档位，本文件保持零依赖，方便纯函数单测直接加载。
 */

export const LAYOUT_SETTLE = {
  /** 卡片收位：从略小、略低的位置回到最终形态，不改变可见度。 */
  card: {
    duration: 140,
    scaleFrom: 0.96,
    rise: 6,
    stagger: 12,
    /** 只让前两行错峰，再往后的行同时进场，整体必须"点完就到"。 */
    maxStaggeredRows: 2,
  },
  /** 切换后多久内挂载的行算"本次切换的一部分"，超出就正常直接显示。 */
  window: 240,
} as const;

/** 第 rowIndex 行的收位延迟：前 2 行依次错峰，之后取满延迟。 */
export function settleDelayForRow(rowIndex: number): number {
  const index = Number.isFinite(rowIndex) ? Math.max(0, Math.floor(rowIndex)) : 0;
  const staggered = Math.min(index, LAYOUT_SETTLE.card.maxStaggeredRows);
  return staggered * LAYOUT_SETTLE.card.stagger;
}

/**
 * 行挂载/更新时是否要播放收位。
 * `settleAt` 是最近一次切换布局的时间戳，0 表示还没切过；滚动中新挂载的行
 * 距切换已经超过 window，就直接显示，不重复播放。
 */
export function shouldSettleOnMount(settleAt: number, now: number): boolean {
  if (!Number.isFinite(settleAt) || settleAt <= 0) return false;
  const elapsed = now - settleAt;
  return elapsed >= 0 && elapsed <= LAYOUT_SETTLE.window;
}

/** 一次切换收位结束的总时长，供自测断言使用。 */
export function layoutSettleTotalDuration(): number {
  return LAYOUT_SETTLE.card.duration + LAYOUT_SETTLE.card.maxStaggeredRows * LAYOUT_SETTLE.card.stagger;
}