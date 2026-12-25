/**
 * 首页布局切换（列表 / 网格 / 大图）的过渡参数。
 *
 * 现状与约束：
 * - 三种布局共用同一个单列 FlatList，切换时行数据整体换掉，所有可见行都是新组件。
 * - 给每个 cell 挂 Reanimated 的 layout / entering 会拖慢滚动（已实测回滚，见
 *   docs/performance-jank-diagnosis.md），所以这里**不碰布局属性**：
 *   行只在挂载后做一次 transform + opacity 的"落位"，列表结构本身不参与动画。
 * - 顶部标题、搜索栏、频道条属于 ListHeader，不随布局重建，切换时保持不动，
 *   只有下面的卡片收起再落位，观感上是"同一个容器里的内容重新排布"。
 *
 * 数值对齐 src/ui/motionSystem.ts 的档位（standard 200ms / stagger micro 24ms /
 * sectionRise 12px），本文件保持零依赖，方便纯函数单测直接加载。
 */

export const LAYOUT_SETTLE = {
  /** 切换瞬间的压暗：只负责盖住"重排发生的那一帧"，不做主角。 */
  scrim: {
    peak: 0.45,
    fadeIn: 70,
    fadeOut: 170,
  },
  /** 卡片落位：从略小、略低、透明的位置收到最终形态。 */
  card: {
    duration: 200,
    scaleFrom: 0.92,
    rise: 12,
    stagger: 24,
    /** 只让前几行错峰，再往后的行同时进场，避免总时长被行数拖长。 */
    maxStaggeredRows: 4,
  },
  /** 切换后多久内挂载的行算"本次切换的一部分"，超出就正常直接显示。 */
  window: 300,
} as const;

/** 第 rowIndex 行的落位延迟：前 4 行依次错峰，之后取满延迟。 */
export function settleDelayForRow(rowIndex: number): number {
  const index = Number.isFinite(rowIndex) ? Math.max(0, Math.floor(rowIndex)) : 0;
  const staggered = Math.min(index, LAYOUT_SETTLE.card.maxStaggeredRows);
  return staggered * LAYOUT_SETTLE.card.stagger;
}

/**
 * 行挂载时是否要播放落位。
 * `settleAt` 是最近一次切换布局的时间戳，0 表示还没切过；滚动中新挂载的行
 * 距切换已经超过 window，就直接显示，不重复播放入场。
 */
export function shouldSettleOnMount(settleAt: number, now: number): boolean {
  if (!Number.isFinite(settleAt) || settleAt <= 0) return false;
  const elapsed = now - settleAt;
  return elapsed >= 0 && elapsed <= LAYOUT_SETTLE.window;
}

/** 一次切换从压暗到全部落位结束的总时长，供自测断言使用。 */
export function layoutSettleTotalDuration(): number {
  return (
    LAYOUT_SETTLE.scrim.fadeIn +
    LAYOUT_SETTLE.card.duration +
    LAYOUT_SETTLE.card.maxStaggeredRows * LAYOUT_SETTLE.card.stagger
  );
}