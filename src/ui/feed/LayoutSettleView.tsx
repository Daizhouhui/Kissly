/**
 * 布局切换时给一行做的"收位"动画。
 *
 * 关键取舍：
 * - 只动 transform，不动 opacity、不动布局属性：内容全程可见，不会出现
 *   "整屏泛白 → 内容慢慢浮出来"的观感，滚动时的测量与复用也不受影响；
 * - 行可能是重建的（切网格），也可能只是重渲染（列表 ↔ 大图），所以既要处理
 *   挂载时开跑，也要处理已挂载行的 settleAt 变化；
 * - 不用 Reanimated 的 entering：它对每个新挂载的 cell 都会触发，滚动时会和
 *   列表复用互相拖累。
 */

import { memo, useEffect, useRef } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { LAYOUT_SETTLE, settleDelayForRow, shouldSettleOnMount } from './layoutSettle';

export type LayoutSettleViewProps = {
  /** 最近一次切换布局的时间戳；0 表示还没切过。 */
  settleAt: number;
  /** 这一行在列表里的位置，用来算错峰延迟。 */
  rowIndex: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
};

const SCALE_RANGE = 1 - LAYOUT_SETTLE.card.scaleFrom;

/**
 * 与 motionSystem 的签名曲线同一组控制点。
 * Reanimated 4 的 withTiming 要求 easing 是 worklet，直接用 `react-native` 的
 * Easing 会在真机上抛 "The easing function is not a worklet"，所以这里用
 * Reanimated 自带的 Easing 重建同一条曲线。
 */
const SETTLE_EASING = Easing.bezier(0.2, 0, 0.1, 1);

function LayoutSettleViewBase({ settleAt, rowIndex, style, children }: LayoutSettleViewProps) {
  // 挂载时就决定起点：属于本次切换就从略小的位置起跑，否则直接停在终态。
  const progress = useSharedValue(shouldSettleOnMount(settleAt, Date.now()) ? 0 : 1);
  const handledSettleAt = useRef<number | null>(null);

  useEffect(() => {
    if (handledSettleAt.current === settleAt) return;
    handledSettleAt.current = settleAt;
    if (!shouldSettleOnMount(settleAt, Date.now())) return;
    progress.value = 0;
    progress.value = withDelay(
      settleDelayForRow(rowIndex),
      withTiming(1, {
        duration: LAYOUT_SETTLE.card.duration,
        easing: SETTLE_EASING,
      })
    );
  }, [progress, rowIndex, settleAt]);

  const animatedStyle = useAnimatedStyle(() => {
    const value = progress.value;
    return {
      transform: [
        { translateY: (1 - value) * LAYOUT_SETTLE.card.rise },
        { scale: LAYOUT_SETTLE.card.scaleFrom + SCALE_RANGE * value },
      ],
    };
  });

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

export const LayoutSettleView = memo(LayoutSettleViewBase);