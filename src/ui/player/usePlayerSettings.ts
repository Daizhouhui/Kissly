import { useRef } from 'react';

import { useAppStore } from '@/src/core/store';
import type { Settings } from '@/src/core/types';

/**
 * 播放页专用：这些开关只由「页面体以外的子树」消费：
 * - 逐词/生词着色 → `OverlayCueTokens` 与 `TranscriptList` 各自订阅；
 * - 播放手势 → `PlayerGestureLayer` 与 `PlayerGestureBridge` 各自订阅。
 * 页面体不再读它们，所以它们变化时页面体不必要地整棵重提交。
 */
const SINKED_KEYS = [
  'karaokeHighlight',
  'vocabularyHighlight',
  'playerGestures',
] as const;

function equalExceptSinked(prev: Settings, next: Settings): boolean {
  if (prev === next) return true;
  const keys = Object.keys(next) as Array<keyof Settings>;
  if (keys.length !== Object.keys(prev).length) return false;
  for (const key of keys) {
    if ((SINKED_KEYS as readonly string[]).includes(key as string)) continue;
    if (!Object.is(prev[key], next[key])) return false;
  }
  return true;
}

/**
 * 返回引用稳定的 `settings`：当本次变更只动了已下沉的字段时，返回上一个对象，
 * 让页面体跳过这次渲染。`subtitle` 等子树引用由 store 的 `stabilizeSettings` 保证复用，
 * 因此这里只需比较顶层键。
 *
 * 注意：返回对象里的已下沉字段可能是旧值，**页面体不得读取它们**
 * （`scripts/test-player-settings-subscription.mjs` 会守住这条）。
 */
export function usePlayerSettings(): Settings {
  const settings = useAppStore((state) => state.settings);
  const stableRef = useRef(settings);
  const stable = stableRef.current;
  if (stable !== settings) {
    if (!equalExceptSinked(stable, settings)) stableRef.current = settings;
  }
  return stableRef.current;
}