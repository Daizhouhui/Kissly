import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent } from 'react-native';

import { MOTION } from './motionSystem';

/** 小菜单/锚定气泡统一的进场、退场时长与缩放参数。 */
export const POPOVER_MOTION = {
  /** 淡入用最快档：气泡必须像"跟着手指出现" */
  inOpacityMs: MOTION.duration.instant,
  /** 位移比淡入略慢，才有轻微的层次感 */
  inTransformMs: 120,
  /** 退场必须比入场短，用户只需要确认它消失了 */
  outMs: MOTION.duration.instant - 20,
  initialScale: 0.95,
  exitScale: 0.96,
  shift: MOTION.distance.popoverShift,
} as const;

/** 开关滑块统一位移时长。 */
export const SWITCH_KNOB_MS = MOTION.duration.quick;

type SheetSpringConfig = {
  damping: number;
  stiffness: number;
  mass?: number;
};

export type SheetTransitionOptions = {
  /** 横屏居中弹层：额外使用缩放进出场。 */
  landscape?: boolean;
  /** 未测量到真实高度时的位移距离，也是收起时的回落距离。 */
  fallbackDistance: number;
  /** 是否通过 onLayout 记录弹层实际高度作为位移距离。 */
  measureHeight?: boolean;
  openOpacityMs: number;
  openTranslateMs: number;
  openScaleMs?: number;
  closeOpacityMs: number;
  closeTranslateMs: number;
  closeScaleMs?: number;
  /** 不传则使用 timing；传入则进场位移改用 spring。 */
  openTranslateSpring?: SheetSpringConfig;
  exitScale?: number;
};

/**
 * 大弹层统一进出场动画：
 * - 遮罩淡入淡出独立于卡片位移，避免整卡透明度合成掉帧
 * - 挂载/布局完成后延迟两帧再启动原生动画
 * - 退场动画结束前保持挂载，结束后再卸载
 */
export function useSheetTransition(
  visible: boolean,
  options: SheetTransitionOptions
) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [mounted, setMounted] = useState(false);
  const mountedRef = useRef(false);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const heightRef = useRef(0);

  useEffect(() => {
    const opts = optionsRef.current;
    if (visible) {
      if (!mountedRef.current) {
        mountedRef.current = true;
        opacity.setValue(0);
        translateY.setValue(opts.fallbackDistance);
        scale.setValue(opts.landscape ? opts.exitScale ?? 0.96 : 1);
        setMounted(true);
      }
      return;
    }
    if (!mountedRef.current) return;
    animRef.current?.stop();
    const closeDistance =
      opts.measureHeight && heightRef.current > 0
        ? heightRef.current
        : opts.fallbackDistance;
    const animations: Animated.CompositeAnimation[] = [
      Animated.timing(opacity, {
        toValue: 0,
        duration: opts.closeOpacityMs,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: closeDistance,
        duration: opts.closeTranslateMs,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ];
    if (opts.landscape) {
      animations.push(
        Animated.timing(scale, {
          toValue: opts.exitScale ?? 0.96,
          duration: opts.closeScaleMs ?? opts.closeOpacityMs,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        })
      );
    }
    const anim = Animated.parallel(animations);
    animRef.current = anim;
    anim.start(({ finished }) => {
      if (!finished) return;
      mountedRef.current = false;
      setMounted(false);
    });
    return () => anim.stop();
  }, [visible, opacity, translateY, scale]);

  useEffect(() => {
    if (!mounted || !visible) return;
    const opts = optionsRef.current;
    animRef.current?.stop();
    let cancelled = false;
    let rafFirst = 0;
    let rafSecond = 0;
    rafFirst = requestAnimationFrame(() => {
      rafSecond = requestAnimationFrame(() => {
        if (cancelled) return;
        const startDistance =
          opts.measureHeight && heightRef.current > 0
            ? heightRef.current
            : opts.fallbackDistance;
        translateY.setValue(startDistance);
        const animations: Animated.CompositeAnimation[] = [
          Animated.timing(opacity, {
            toValue: 1,
            duration: opts.openOpacityMs,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          opts.openTranslateSpring
            ? Animated.spring(translateY, {
                toValue: 0,
                damping: opts.openTranslateSpring.damping,
                stiffness: opts.openTranslateSpring.stiffness,
                mass: opts.openTranslateSpring.mass,
                useNativeDriver: true,
              })
            : Animated.timing(translateY, {
                toValue: 0,
                duration: opts.openTranslateMs,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }),
        ];
        if (opts.landscape) {
          animations.push(
            Animated.timing(scale, {
              toValue: 1,
              duration: opts.openScaleMs ?? opts.openTranslateMs,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            })
          );
        }
        const anim = Animated.parallel(animations);
        animRef.current = anim;
        anim.start();
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafFirst);
      cancelAnimationFrame(rafSecond);
      animRef.current?.stop();
    };
  }, [visible, mounted, opacity, translateY, scale]);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    if (!optionsRef.current.measureHeight) return;
    const nextHeight = event.nativeEvent.layout.height;
    if (nextHeight > 0) heightRef.current = nextHeight;
  }, []);

  return { mounted, opacity, translateY, scale, onLayout };
}

/** 各弹层沿用的动效参数，集中维护，避免每处各写一套数字。 */
export const SHEET_TRANSITIONS = {
  /** 播放页主设置面板：面积大，位移走最慢档，但只比标准慢 80ms。 */
  player: {
    openOpacityMs: MOTION.duration.standard,
    openTranslateMs: MOTION.duration.slow,
    openScaleMs: MOTION.duration.standard,
    closeOpacityMs: MOTION.duration.exit,
    closeTranslateMs: 200,
    closeScaleMs: MOTION.duration.exit,
  },
  /** 评分/轻量弹层：比主面板再快一档。 */
  rate: {
    openOpacityMs: 180,
    openTranslateMs: 240,
    openScaleMs: 180,
    closeOpacityMs: 140,
    closeTranslateMs: 180,
    closeScaleMs: 140,
  },
  /** 通用小面板：靠 spring 收尾，时长只影响淡入。 */
  generic: {
    openOpacityMs: 160,
    openTranslateMs: 0,
    closeOpacityMs: 140,
    closeTranslateMs: 160,
    openTranslateSpring: { damping: 20, stiffness: 220 },
  },
} as const;

/** 开关组件统一滑块动画，返回 0~1 的驱动值。 */
export function useSwitchKnob(value: boolean) {
  const knob = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(knob, {
      toValue: value ? 1 : 0,
      duration: SWITCH_KNOB_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [value, knob]);
  return knob;
}