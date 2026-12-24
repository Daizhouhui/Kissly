/**
 * 播放时钟（秒级）外部 store。
 *
 * 播放页原先把「当前播放秒数」放在 PlayerScreen 的 useState 里，桥接侧每次
 * 上报进度都会让整页重渲染一遍；而进度条、时间文本、字幕高亮其实各自都能
 * 只关心自己要的那部分。这里把时间做成一个不经过 React 的订阅源：
 *
 * - 需要平滑时间的地方（进度条、时间文本）用 useSyncExternalStore 订阅；
 * - 需要「跨句」的地方用 activeCueIndex 状态，只有换句时才重渲染。
 */
export type PlaybackClockStore = {
  get: () => number;
  set: (value: number) => void;
  subscribe: (listener: () => void) => () => void;
};

const MIN_STEP_SECONDS = 0.001;

export function createPlaybackClock(initial = 0): PlaybackClockStore {
  let value = Number.isFinite(initial) ? initial : 0;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next: number) => {
      if (!Number.isFinite(next)) return;
      if (Math.abs(next - value) < MIN_STEP_SECONDS) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}