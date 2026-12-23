/**
 * 逐句稿列表的行高偏移缓存（perf: transcript-layout-prefix）。
 *
 * FlatList 的 `getItemLayout` 会被 VirtualizedList 在布局与滚动的每一帧里对
 * 多个 index 反复调用。旧实现每次调用都从 0 累加到 index，612 句的逐句稿单次
 * 最坏要做 612 次 Map 查找；滚动时一帧就有几十次调用，JS 线程被这类纯算术
 * 占满，表现为拖动进度条、滚动逐句稿时掉帧。
 *
 * 这里改成前缀和缓存：
 * - `offsets[i]` 是第 i 行的起点，重建一次之后每次读取是 O(1)；
 * - 只有行高或估算均值真的变化时才把 `dirtyFrom` 往前提，下一次读取做一次
 *   增量重建；
 * - 未测量行用实测均值估算，并**持续跟随**最新均值（不是一次性锁死）。
 *   估算必须一直逼近真实行高：offset 是累加量，未测量行越多、偏差越会被
 *   放大，进而让"跟随当前句"的滚动反复纠偏，越播越卡。
 */

export type TranscriptLayoutState = {
  /** offsets[i] 为第 i 行起点，长度为 lengths.length + 1。 */
  offsets: number[];
  /** lengths[i] 为第 i 行实测高度，0 表示未测量。 */
  lengths: number[];
  /** 未测量行的估算行高，跟随实测均值更新。 */
  fallback: number;
  /** 从该 index 起 offsets 需要重算。 */
  dirtyFrom: number;
  /** 当前已知总行数。 */
  total: number;
};

export const DEFAULT_TRANSCRIPT_FALLBACK = 140;

/** 估算行高的下限：再矮的行也至少有 40dp，防止 offset 塌陷。 */
const MIN_FALLBACK = 40;

/** 均值变化小于该值时不动缓存，避免逐行测量时反复全量重建。 */
const FALLBACK_EPSILON = 1;

export function createTranscriptLayout(
  initialFallback: number = DEFAULT_TRANSCRIPT_FALLBACK
): TranscriptLayoutState {
  return {
    offsets: [0],
    lengths: [],
    fallback:
      Number.isFinite(initialFallback) && initialFallback > 0
        ? initialFallback
        : DEFAULT_TRANSCRIPT_FALLBACK,
    dirtyFrom: 0,
    total: 0,
  };
}

/** cues 数量变化时同步数组长度；已有测量值尽量保留（同一视频重译不应丢）。 */
export function ensureTranscriptLayout(
  state: TranscriptLayoutState,
  total: number
): void {
  const next = Math.max(0, Math.floor(total));
  if (state.total === next) return;
  if (next < state.total) {
    state.lengths.length = next;
    state.offsets.length = next + 1;
  } else {
    while (state.lengths.length < next) state.lengths.push(0);
    while (state.offsets.length < next + 1) state.offsets.push(0);
  }
  state.total = next;
  state.dirtyFrom = 0;
}

function rowLength(state: TranscriptLayoutState, index: number): number {
  const measured = state.lengths[index];
  return measured && measured > 0 ? measured : state.fallback;
}

function rebuildFrom(state: TranscriptLayoutState, from: number): void {
  const start = Math.max(0, Math.min(from, state.total));
  if (state.offsets.length < state.total + 1) {
    state.offsets.length = state.total + 1;
  }
  if (start === 0) state.offsets[0] = 0;
  for (let i = start; i < state.total; i += 1) {
    state.offsets[i + 1] = state.offsets[i] + rowLength(state, i);
  }
  state.dirtyFrom = state.total;
}

/**
 * 写入一行实测高度。同值写入是空操作，避免 onLayout 抖动反复触发重建。
 */
export function setTranscriptRowHeight(
  state: TranscriptLayoutState,
  index: number,
  height: number
): boolean {
  if (!Number.isFinite(height) || height <= 0) return false;
  if (index < 0 || index >= state.total) return false;
  const rounded = Math.round(height * 100) / 100;
  const previous = state.lengths[index];
  if (previous === rounded) return false;
  state.lengths[index] = rounded;
  if (state.dirtyFrom > index) state.dirtyFrom = index;
  return true;
}

/**
 * 用实测样本更新估算均值。均值是 offset 的基准，必须持续跟随：
 * 一次性锁死会让未测量行的累计偏移越走越偏，滚动跟随反而更卡。
 * 只有均值变化达到阈值时才置脏，避免每行 onLayout 都全量重建。
 */
export function updateTranscriptFallback(
  state: TranscriptLayoutState,
  sum: number,
  count: number
): boolean {
  if (!Number.isFinite(sum) || !Number.isFinite(count) || count < 1) {
    return false;
  }
  const average = sum / count;
  if (!Number.isFinite(average) || average <= 0) return false;
  const next = Math.max(MIN_FALLBACK, Math.round(average));
  if (Math.abs(next - state.fallback) < FALLBACK_EPSILON) return false;
  state.fallback = next;
  state.dirtyFrom = 0;
  return true;
}

export type TranscriptItemLayout = {
  length: number;
  offset: number;
  index: number;
};

/**
 * 等价于 FlatList 的 getItemLayout。首次读取或行高变化后做一次增量重建，
 * 其余情况直接读前缀和。
 */
export function transcriptItemLayout(
  state: TranscriptLayoutState,
  index: number,
  total: number = state.total
): TranscriptItemLayout {
  ensureTranscriptLayout(state, total);
  if (state.total === 0) {
    return { length: state.fallback, offset: 0, index };
  }
  const safeIndex = Math.max(0, Math.min(index, state.total - 1));
  if (state.dirtyFrom <= safeIndex) rebuildFrom(state, state.dirtyFrom);
  return {
    length: rowLength(state, safeIndex),
    offset: state.offsets[safeIndex] || 0,
    index,
  };
}

/** 完整内容高度，供无测量时的滚动兜底使用。 */
export function transcriptContentHeight(state: TranscriptLayoutState): number {
  ensureTranscriptLayout(state, state.total);
  if (state.total === 0) return 0;
  if (state.dirtyFrom < state.total) rebuildFrom(state, state.dirtyFrom);
  return state.offsets[state.total] || 0;
}

/** 测试与切换视频时复位。 */
export function resetTranscriptLayout(state: TranscriptLayoutState): void {
  state.offsets = [0];
  state.lengths = [];
  state.dirtyFrom = 0;
  state.total = 0;
}