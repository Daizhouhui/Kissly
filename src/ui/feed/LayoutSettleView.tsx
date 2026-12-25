/**
 * 布局切换时给一行做的"落位"动画。
 *
 * 刻意只动 transform + opacity：
 * - 布局属性（width/height/flex）一概不碰，滚动的测量与复用不受影响；
 * - 只在行挂载时播一次，滚动中新挂载的行只要过了切换时间窗就直接显示；
 * - 没有用 Reanimated 的 entering，因为它对每个新挂载的 cell 都会触发，
 *   滚动时会和列表复用互相拖累。
 */

import { memo, useEffect, useMemo } from 'react';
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
  // 挂载的那一刻就决定要不要落位：符合条件才从 0 起跑，否则直接停在终态，
  // 避免滚动中新挂载的行先闪一帧空白。
  const settles = useMemo(() => shouldSettleOnMount(settleAt, Date.now()), [settleAt]);
  const progress = useSharedValue(settles ? 0 : 1);

  useEffect(() => {
    if (!settles) return;
    progress.value = withDelay(
      settleDelayForRow(rowIndex),
      withTiming(1, {
        duration: LAYOUT_SETTLE.card.duration,
        easing: SETTLE_EASING,
      })
    );
  }, [progress, rowIndex, settles]);

  const animatedStyle = useAnimatedStyle(() => {
    const value = progress.value;
    return {
      opacity: value,
      transform: [
        { translateY: (1 - value) * LAYOUT_SETTLE.card.rise },
        { scale: LAYOUT_SETTLE.card.scaleFrom + SCALE_RANGE * value },
      ],
    };
  });

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

export const LayoutSettleView = memo(LayoutSettleViewBase);