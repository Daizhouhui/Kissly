import { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useReducedMotion } from '../../app/a11y/useReducedMotion';
import { MOTION } from './theme';

/**
 * 播放器按压反馈同源 token。
 * 口径与共享 `src/ui/components/pressFeedback`（默认 scale 0.97 / opacity 0.97）对齐：
 * 架构边界禁止 player/ui 反引 `src/ui/**`，故在 player 层独立定义同一数值。
 * 长列表行不消费 scale（见 transcript-list.styles.ts 的 rowPressed 注释），仅复用 opacity。
 */
export const PRESS_FEEDBACK = {
  /** 按压态缩放（0.96–0.97 区间取上沿）。 */
  scale: 0.97,
  /** 按压态不透明度。 */
  opacity: 0.9,
  /** 按压反馈时长，复用 MOTION.press（120–160ms 区间）。 */
  duration: MOTION.press,
} as const;

export const PRESS_FEEDBACK_MS = PRESS_FEEDBACK.duration;

/**
 * 按压反馈动画：shared value 驱动 scale/opacity，UI 线程过渡，不在 JS 线程 setState。
 * 减动效开启时去掉 scale（位移/缩放类反馈），保留 opacity 反馈。
 */
export function usePressFeedback() {
  const reducedMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => {
    const isDown = pressed.value === 1;
    return {
      opacity: isDown ? PRESS_FEEDBACK.opacity : 1,
      transform: [{ scale: reducedMotion ? 1 : isDown ? PRESS_FEEDBACK.scale : 1 }],
    };
  });

  const animate = (target: 0 | 1) => {
    pressed.value = withTiming(target, {
      duration: PRESS_FEEDBACK.duration,
      easing: Easing.out(Easing.cubic),
    });
  };

  return {
    animatedStyle,
    onPressIn: () => animate(1),
    onPressOut: () => animate(0),
  };
}
