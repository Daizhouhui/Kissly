import { useCallback, useSyncExternalStore } from 'react';

import type { PlaybackClockStore } from '@/src/core/playbackClock';

/**
 * 订阅播放时钟的最新秒数。传 null 时退回 fallback，便于组件在
 * 「还没拿到 store」的极早期渲染里保持原有行为。
 */
export function usePlaybackClockValue(
  clock: PlaybackClockStore | null | undefined,
  fallback = 0
): number {
  const subscribe = useCallback(
    (listener: () => void) => (clock ? clock.subscribe(listener) : () => {}),
    [clock]
  );
  const getSnapshot = useCallback(
    () => (clock ? clock.get() : fallback),
    [clock, fallback]
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}