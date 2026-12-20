import * as Haptics from 'expo-haptics';
import { ReactNode, Ref, useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  GestureResponderEvent,
  LayoutChangeEvent,
  Platform,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { CONTINUOUS_CORNER, RADIUS, RIPPLE, RadiusToken, radiusValue } from '../tokens';
import { resolveRippleCenter } from './rippleGeometry';
import { useAppTheme } from './theme';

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
  /** Legacy fixed diameter; normal use should let the ripple size itself. */
  rippleSize?: number;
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
  rippleSize,
  haptic = false,
  pressableRef,
  collapsable,
  disabled,
  onPressIn,
  onPressOut,
  onLayout,
  ...rest
}: AppPressableProps) {
  const theme = useAppTheme();
  const progress = useRef(new Animated.Value(0)).current;
  const rippleOpacity = useRef(new Animated.Value(1)).current;
  const fadeAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const rippleActiveRef = useRef(false);
  const pressStartedAtRef = useRef(0);
  const containerRef = useRef<any>(null);
  const pressTokenRef = useRef(0);
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const [ripple, setRipple] = useState<{ x: number; y: number; size: number } | null>(
    null
  );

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

  useEffect(() => {
    return () => {
      pressTokenRef.current += 1;
      rippleActiveRef.current = false;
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

  const handlePressIn = (event: GestureResponderEvent) => {
    if (feedback === 'ripple' && !disabled) {
      if (haptic) triggerHaptic(haptic);
      const native = event.nativeEvent;
      const fallbackWidth = layout.width || 0;
      const fallbackHeight = layout.height || 0;
      // 每次按压一个 token：松手/新的按压/卸载后，迟到的 measureInWindow 回调直接作废。
      const token = pressTokenRef.current + 1;
      pressTokenRef.current = token;
      fadeAnimRef.current?.stop();
      rippleActiveRef.current = true;
      pressStartedAtRef.current = Date.now();

      const showRipple = (centerX: number, centerY: number, width: number, height: number) => {
        if (token !== pressTokenRef.current || !rippleActiveRef.current) return;
        const x = centerX;
        const y = centerY;
        const maxDistance = Math.max(
          Math.hypot(x, y),
          Math.hypot(Math.max(0, width - x), y),
          Math.hypot(x, Math.max(0, height - y)),
          Math.hypot(Math.max(0, width - x), Math.max(0, height - y))
        );
        const size = rippleSize ?? Math.max(24, maxDistance * 2);
        rippleOpacity.stopAnimation();
        rippleOpacity.setValue(1);
        setRipple({ x, y, size });
        progress.stopAnimation();
        progress.setValue(0);
        // 只负责扩散：长按时扩散完成后保持完整波纹，松手后再淡出。
        Animated.timing(progress, {
          toValue: 1,
          duration: RIPPLE.duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      };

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
        }, 80);
        node.measureInWindow((left: number, top: number, width: number, height: number) => {
          if (settled) return;
          settled = true;
          clearTimeout(fallbackTimer);
          if (token !== pressTokenRef.current || !rippleActiveRef.current) return;
          const center = resolveRippleCenter({
            pageX,
            pageY,
            originLeft: Number(left),
            originTop: Number(top),
            width: Number(width) > 0 ? Number(width) : fallbackWidth,
            height: Number(height) > 0 ? Number(height) : fallbackHeight,
            locationX: native.locationX,
            locationY: native.locationY,
          });
          showRipple(center.x, center.y, center.width, center.height);
        });
      } else {
        showRippleFromLocation();
      }
    }
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    if (feedback === 'ripple' && rippleActiveRef.current) {
      rippleActiveRef.current = false;
      pressTokenRef.current += 1;
      const elapsed = Date.now() - pressStartedAtRef.current;
      const remaining = Math.max(0, RIPPLE.duration - elapsed);
      fadeAnimRef.current?.stop();
      const anim = Animated.sequence([
        Animated.delay(remaining),
        Animated.timing(rippleOpacity, {
          toValue: 0,
          duration: RIPPLE.fadeDuration,
          easing: Easing.out(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]);
      fadeAnimRef.current = anim;
      anim.start(({ finished }) => {
        if (finished && !rippleActiveRef.current) setRipple(null);
      });
    }
    onPressOut?.(event);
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
      onPressOut={handlePressOut}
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
                    outputRange: [0.2, 1],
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
