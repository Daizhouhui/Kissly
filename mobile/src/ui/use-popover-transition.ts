import { useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';

import { POPOVER_MOTION } from './motion';

export type PopoverOrigin = 'below' | 'above' | 'center';

const {
  inOpacityMs: IN_OPACITY_MS,
  inTransformMs: IN_TRANSFORM_MS,
  outMs: OUT_MS,
  initialScale: INITIAL_SCALE,
  exitScale: EXIT_SCALE,
  shift: SHIFT,
} = POPOVER_MOTION;

function shiftFor(origin: PopoverOrigin) {
  if (origin === 'below') return -SHIFT;
  if (origin === 'above') return SHIFT;
  return 0;
}

/**
 * 统一小菜单/锚定气泡的进场与退场动画：
 * - 90/110ms 快速展开：淡入 + 0.95→1 缩放 + 从锚定方向位移 3px
 * - 85ms 反向收起，动画结束后再卸载
 */
export function usePopoverTransition(visible: boolean, origin: PopoverOrigin = 'center') {
  const [mounted, setMounted] = useState(false);
  const mountedRef = useRef(false);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(INITIAL_SCALE)).current;
  const shift = useRef(new Animated.Value(0)).current;
  const originRef = useRef<PopoverOrigin>(origin);
  originRef.current = origin;

  useEffect(() => {
    if (visible) {
      if (!mountedRef.current) {
        mountedRef.current = true;
        opacity.setValue(0);
        scale.setValue(INITIAL_SCALE);
        shift.setValue(shiftFor(originRef.current));
        setMounted(true);
      }
      return;
    }
    if (!mountedRef.current) return;
    animRef.current?.stop();
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: OUT_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: EXIT_SCALE,
        duration: OUT_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(shift, {
        toValue: shiftFor(originRef.current),
        duration: OUT_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    animRef.current = anim;
    anim.start(({ finished }) => {
      if (!finished) return;
      mountedRef.current = false;
      setMounted(false);
    });
    return () => anim.stop();
  }, [visible, opacity, scale, shift]);

  useEffect(() => {
    if (!mounted || !visible) return;
    animRef.current?.stop();
    let cancelled = false;
    let rafId = 0;
    rafId = requestAnimationFrame(() => {
      if (cancelled) return;
      const anim = Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: IN_OPACITY_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: IN_TRANSFORM_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(shift, {
          toValue: 0,
          duration: IN_TRANSFORM_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);
      animRef.current = anim;
      anim.start();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      animRef.current?.stop();
    };
  }, [mounted, visible, opacity, scale, shift]);

  const animatedStyle = {
    opacity,
    transform: [{ translateY: shift }, { scale }],
  };

  return { mounted, opacity, animatedStyle };
}