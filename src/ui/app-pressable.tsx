import * as Haptics from 'expo-haptics';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  GestureResponderEvent,
  LayoutChangeEvent,
  Platform,
  Pressable,
  PressableProps,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { CONTINUOUS_CORNER, RADIUS, RIPPLE, RadiusToken, radiusValue } from '../tokens';
import {
  computeRippleGeometry,
  isCompactRippleControl,
  resolveRippleAnchor,
  resolveRippleCenter,
} from './rippleGeometry';
import { useAppTheme } from './theme';
import { usePressRippleGate } from './usePressRippleGate';

type Feedback = 'ripple' | 'opacity' | 'none';
type RippleTone = 'surface' | 'onColor';
type HapticStrength = 'tiny' | 'light' | 'medium' | 'heavy' | false;

export type AppPressableProps = Omit<PressableProps, 'style' | 'children'> & {
  children?: ReactNode;
  style?: PressableProps['style'];
  /** `ripple` for buttons/cards/list rows, `opacity` for text links and toggles. */
  feedback?: Feedback;
  /** Surface uses a translucent black/white wash; onColor is for colored buttons. */
  tone?: RippleTone;
  rippleColor?: string;
  radius?: number | RadiusToken;
  haptic?: HapticStrength;
  pressableRef?: any;
  collapsable?: boolean;
};

export function triggerHaptic(strength: Exclude<HapticStrength, false>) {
  if (Platform.OS === 'web') return;
  if (strength === 'tiny') {
    if (Platform.OS === 'android') {
      const type =
        Number(Platform.Version) >= 34
          ? Haptics.AndroidHaptics.Segment_Frequent_Tick
          : Haptics.AndroidHaptics.Clock_Tick;
      Haptics.performAndroidHapticsAsync(type).catch(() => {
        Haptics.selectionAsync().catch(() => {});
      });
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    return;
  }
  const style =
    strength === 'heavy'
      ? Haptics.ImpactFeedbackStyle.Heavy
      : strength === 'medium'
        ? Haptics.ImpactFeedbackStyle.Medium
        : Haptics.ImpactFeedbackStyle.Light;
  Haptics.impactAsync(style).catch(() => {});
}

function resolvedRadius(
  style: PressableProps['style'],
  radius: number | RadiusToken | undefined
) {
  if (typeof radius === 'number') return radius;
  if (radius) return radiusValue(radius);
  const base = typeof style === 'function' ? style({ pressed: false, hovered: false } as any) : style;
  const flattened = StyleSheet.flatten(base) as ViewStyle | undefined;
  return typeof flattened?.borderRadius === 'number'
    ? flattened.borderRadius
    : undefined;
}

function hasCorner(style: PressableProps['style']) {
  const base = typeof style === 'function' ? style({ pressed: false, hovered: false } as any) : style;
  const flattened = StyleSheet.flatten(base) as ViewStyle | undefined;
  if (!flattened) return false;
  return (
    typeof flattened.borderRadius === 'number' ||
    typeof flattened.borderTopLeftRadius === 'number' ||
    typeof flattened.borderTopRightRadius === 'number' ||
    typeof flattened.borderBottomLeftRadius === 'number' ||
    typeof flattened.borderBottomRightRadius === 'number'
  );
}

/**
 * 容器没有显式圆角时，按实际尺寸自动匹配波纹形状：
 * 近似方形 → 圆形；矮条/小号文字按钮 → 胶囊形；大面积区域 → 保持直角矩形。
 * 容器本身已有圆角（圆角矩形/胶囊/圆形）时始终跟随容器自身圆角。
 */
function autoRippleRadius(layout: { width: number; height: number }) {
  const { width, height } = layout;
  if (width <= 0 || height <= 0) return undefined;
  const min = Math.min(width, height);
  const max = Math.max(width, height);
  const ratio = (max - min) / max;
  if (ratio <= 0.25) return min / 2;
  if (height <= 48) return min / 2;
  return undefined;
}

/**
 * The single press surface for Kissly.
 *
 * Ripple geometry is clipped by the same rounded surface that receives the
 * press. Cards with shadows should keep the shadow on an outer wrapper and
 * place AppPressable inside it; otherwise iOS clips the shadow.
 */
export function AppPressable({
  children,
  style,
  feedback = 'ripple',
  tone = 'surface',
  rippleColor,
  radius,
  haptic = false,
  pressableRef,
  collapsable,
  disabled,
  onPressIn,
  onPressMove,
  onPressOut,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  onLayout,
  ...rest
}: AppPressableProps) {
  const theme = useAppTheme();
  const progress = useRef(new Animated.Value(0)).current;
  const rippleOpacity = useRef(new Animated.Value(1)).current;
  const fadeAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const rippleActiveRef = useRef(false);
  const rippleVisibleRef = useRef(false);
  const containerRef = useRef<any>(null);
  const pressTokenRef = useRef(0);
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const [ripple, setRipple] = useState<{
    x: number;
    y: number;
    size: number;
    startScale: number;
  } | null>(null);

  const setContainerRef = useCallback(
    (node: any) => {
      containerRef.current = node;
      const target: any = pressableRef;
      if (typeof target === 'function') target(node);
      else if (target && typeof target === 'object') {
        try {
          target.current = node;
        } catch {}
      }
    },
    [pressableRef]
  );

  const fadeRipple = useCallback(() => {
    if (!rippleVisibleRef.current) return;
    rippleVisibleRef.current = false;
    fadeAnimRef.current?.stop();
    // 松手或判定为滑动后立即淡出，不等扩散动画跑完。
    const anim = Animated.timing(rippleOpacity, {
      toValue: 0,
      duration: RIPPLE.fadeDuration,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    });
    fadeAnimRef.current = anim;
    anim.start(({ finished }) => {
      if (finished && !rippleVisibleRef.current) {
        progress.stopAnimation();
        setRipple(null);
      }
    });
  }, [progress, rippleOpacity]);

  const cancelRipple = useCallback(() => {
    pressTokenRef.current += 1;
    fadeRipple();
  }, [fadeRipple]);

  const showRippleRef = useRef<(event: GestureResponderEvent) => void>(() => {});

  const rippleGate = usePressRippleGate({
    delay: RIPPLE.pressDelay,
    slop: RIPPLE.moveSlop,
    onTrigger: (event) => showRippleRef.current(event),
    onMoveCancel: () => cancelRipple(),
  });

  useEffect(() => {
    return () => {
      pressTokenRef.current += 1;
      rippleActiveRef.current = false;
      rippleVisibleRef.current = false;
      progress.stopAnimation();
      rippleOpacity.stopAnimation();
      fadeAnimRef.current?.stop();
    };
  }, [progress, rippleOpacity]);

  const resolvedColor =
    rippleColor ??
    (tone === 'onColor'
      ? RIPPLE.onColor
      : theme.dark
        ? RIPPLE.surfaceDark
        : RIPPLE.surfaceLight);

  const showRippleAtEvent = (event: GestureResponderEvent) => {
    if (!rippleActiveRef.current) return;
    fadeAnimRef.current?.stop();
    if (haptic) triggerHaptic(haptic);

    const native = event.nativeEvent;
    const fallbackWidth = layout.width || 0;
    const fallbackHeight = layout.height || 0;
    // 每次触发一个 token：松手 / 滑动取消 / 新的按压 / 卸载后，迟到的 measureInWindow 回调直接作废。
    const token = pressTokenRef.current + 1;
    pressTokenRef.current = token;

    const showRipple = (centerX: number, centerY: number, width: number, height: number) => {
      if (token !== pressTokenRef.current || !rippleActiveRef.current) return;
      const anchor = resolveRippleAnchor({
        x: centerX,
        y: centerY,
        width,
        height,
        compactHeight: RIPPLE.compactHeight,
        edgeInset: RIPPLE.edgeInset,
      });
      const geometry = computeRippleGeometry(anchor);
      // 按波纹半径自适应时长：小按钮/小图标几十毫秒内完成，大卡片也不拖沓。
      const duration = Math.round(
        Math.min(
          RIPPLE.duration,
          Math.max(RIPPLE.minDuration, 70 + geometry.maxDistance * 0.22)
        )
      );
      rippleOpacity.stopAnimation();
      rippleOpacity.setValue(1);
      rippleVisibleRef.current = true;
      setRipple({
        x: anchor.x,
        y: anchor.y,
        size: geometry.size,
        startScale: geometry.startScale,
      });
      progress.stopAnimation();
      progress.setValue(0);
      // 只负责扩散：长按时扩散完成后保持完整波纹，松手/滑动后立即淡出。
      Animated.timing(progress, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    };

    // 小按钮、图标、胶囊：直接从容器中心扩散，不依赖异步测量，也不会从边缘起跳被裁。
    if (
      fallbackWidth > 0 &&
      fallbackHeight > 0 &&
      isCompactRippleControl(fallbackWidth, fallbackHeight, RIPPLE.compactHeight)
    ) {
      showRipple(fallbackWidth / 2, fallbackHeight / 2, fallbackWidth, fallbackHeight);
      return;
    }

    const showRippleFromLocation = () => {
      const center = resolveRippleCenter({
        width: fallbackWidth,
        height: fallbackHeight,
        locationX: native.locationX,
        locationY: native.locationY,
      });
      showRipple(center.x, center.y, center.width, center.height);
    };

    const node = containerRef.current;
    const pageX = Number(native.pageX);
    const pageY = Number(native.pageY);
    if (
      Platform.OS !== 'web' &&
      Number.isFinite(pageX) &&
      Number.isFinite(pageY) &&
      node &&
      typeof node.measureInWindow === 'function'
    ) {
      // iOS 上 locationX/Y 可能相对命中的子视图，改用窗口坐标 pageX/Y 减去容器窗口位置。
      let settled = false;
      const fallbackTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        if (token !== pressTokenRef.current || !rippleActiveRef.current) return;
        showRippleFromLocation();
      }, 32);
      node.measureInWindow((left: number, top: number, width: number, height: number) => {
        if (settled) return;
        settled = true;
        clearTimeout(fallbackTimer);
        if (token !== pressTokenRef.current || !rippleActiveRef.current) return;
        const measuredWidth = Number(width) > 0 ? Number(width) : fallbackWidth;
        const measuredHeight = Number(height) > 0 ? Number(height) : fallbackHeight;
        const center = resolveRippleCenter({
          pageX,
          pageY,
          originLeft: Number(left),
          originTop: Number(top),
          width: measuredWidth,
          height: measuredHeight,
          locationX: native.locationX,
          locationY: native.locationY,
        });
        const rawX = pageX - Number(left);
        const rawY = pageY - Number(top);
        // resolveRippleAnchor 会把 hitSlop 落在容器外的触点与贴边触点做中心化/内缩处理。
        showRipple(rawX, rawY, center.width, center.height);
      });
    } else {
      showRippleFromLocation();
    }
  };
  showRippleRef.current = showRippleAtEvent;

  const handlePressIn = (event: GestureResponderEvent) => {
    if (feedback === 'ripple' && !disabled) {
      if (rippleVisibleRef.current) {
        rippleVisibleRef.current = false;
        fadeAnimRef.current?.stop();
        progress.stopAnimation();
        rippleOpacity.stopAnimation();
        setRipple(null);
      }
      rippleActiveRef.current = true;
      rippleGate.handlePressIn(event);
    }
    onPressIn?.(event);
  };

  const handlePressMove = (event: GestureResponderEvent) => {
    if (feedback === 'ripple' && !disabled) {
      rippleGate.handlePressMove(event);
    }
    onPressMove?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    rippleGate.handlePressOut();
    if (feedback === 'ripple') {
      rippleActiveRef.current = false;
      cancelRipple();
    }
    onPressOut?.(event);
  };

  // RN Pressable 在快速点击/滚动接管时会延迟最多 130ms 才回调 onPressOut，
  // 期间波纹定时器已经触发，表现为滑动列表时闪一下或松手后波纹还赖着不动。
  // 直接监听原生触摸事件：一抬手/系统取消就立刻收起，一移动就参与滑动判定。
  const cancelRippleImmediately = () => {
    rippleGate.handlePressOut();
    if (!rippleActiveRef.current) return;
    rippleActiveRef.current = false;
    cancelRipple();
  };

  const handleTouchMove = (event: GestureResponderEvent) => {
    if (feedback === 'ripple' && !disabled) {
      rippleGate.handlePressMove(event);
    }
    onTouchMove?.(event);
  };

  const handleTouchEnd = (event: GestureResponderEvent) => {
    if (feedback === 'ripple' && !disabled) {
      cancelRippleImmediately();
    }
    onTouchEnd?.(event);
  };

  const handleTouchCancel = (event: GestureResponderEvent) => {
    if (feedback === 'ripple' && !disabled) {
      cancelRippleImmediately();
    }
    onTouchCancel?.(event);
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setLayout((current) =>
      current.width === width && current.height === height
        ? current
        : { width, height }
    );
    onLayout?.(event);
  };

  const explicitRadius = resolvedRadius(style, radius);
  const baseRadius =
    explicitRadius !== undefined
      ? explicitRadius
      : feedback === 'ripple' && !hasCorner(style)
        ? autoRippleRadius(layout)
        : undefined;

  return (
    <Pressable
      {...rest}
      ref={setContainerRef}
      collapsable={collapsable}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressMove={handlePressMove}
      onPressOut={handlePressOut}
      onTouchStart={onTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onLayout={handleLayout}
      style={(state) => {
        const base = typeof style === 'function' ? style(state) : style;
        const clip =
          feedback === 'ripple'
            ? [
                styles.clip,
                baseRadius ? { borderRadius: baseRadius } : null,
                (baseRadius !== undefined || hasCorner(style)) ? CONTINUOUS_CORNER : null,
              ]
            : null;
        const opacity =
          feedback === 'opacity' && state.pressed && !disabled
            ? { opacity: 0.7 }
            : null;
        return [base, clip, opacity];
      }}
    >
      {children}
      {ripple ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ripple,
            {
              width: ripple.size,
              height: ripple.size,
              borderRadius: ripple.size / 2,
              left: ripple.x - ripple.size / 2,
              top: ripple.y - ripple.size / 2,
              backgroundColor: resolvedColor,
              opacity: rippleOpacity,
              transform: [
                {
                  scale: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [ripple.startScale, 1],
                  }),
                },
              ],
            },
          ]}
        />
      ) : null}
    </Pressable>
  );
}

export const PRESSABLE_RADIUS = RADIUS;

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  ripple: { position: 'absolute' },
});