import { useCallback, useEffect, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Reanimated, {
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { DURATION } from '@/src/core/foundation/tokens';
import type { AmbientGradient } from '@/src/core/foundation';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  STATIC_AMBIENT_SOURCE,
  useAmbientGradient,
  type AmbientSource,
  type AmbientStrength,
} from '@/src/ui/theme/useAmbientGradient';

/** 装饰层交叉淡入时长（取自 DURATION.slow，≤300ms 预算）。 */
export const AMBIENT_CROSSFADE_MS = DURATION.slow;
/** 滚动多少像素后氛围光完全淡出。 */
export const DEFAULT_AMBIENT_FADE_DISTANCE = 220;
/** 氛围光最小高度（px）。 */
const MIN_GLOW_HEIGHT = 360;
/** 渐变三段位置（顶 / 中 / 底）。 */
const GRADIENT_LOCATIONS: [number, number, number] = [0, 0.55, 1];

type AmbientGlowProps = {
  strength?: AmbientStrength;
  /** Defaults to the static rose fallback (§7.2). */
  source?: AmbientSource;
  /** Scroll offset driving the fade-out; animated on the native driver when provided. */
  scrollY?: SharedValue<number>;
  fadeDistance?: number;
};

type AmbientLayer = { key: string; gradient: AmbientGradient };

function layerKey(gradient: AmbientGradient): string {
  return `${gradient.top}|${gradient.mid}|${gradient.base}|${gradient.heightRatio}`;
}

function GradientLayer({ layer, screenHeight }: { layer: AmbientLayer; screenHeight: number }) {
  const glowHeight = Math.max(MIN_GLOW_HEIGHT, screenHeight * layer.gradient.heightRatio);
  return (
    <LinearGradient
      colors={[layer.gradient.top, layer.gradient.mid, layer.gradient.base]}
      locations={GRADIENT_LOCATIONS}
      style={[styles.glow, { height: glowHeight }]}
    />
  );
}

/**
 * 页面顶部氛围光（设计规格 §7）：动态取色 + 滚动淡出 + 交叉淡入。
 * - 取色来自 cover 封面（useAmbientGradient），失败/离线回退静态玫瑰渐变；
 * - 颜色变化用交叉淡入（两层渐变叠放，只动 opacity，原生驱动）；
 * - 系统开启「减弱动效」时不播动画，直接切换；
 * - 纯装饰层：pointerEvents 关闭，TalkBack / VoiceOver 不播报。
 *
 * E14 基线说明：本层属非手势状态变化，仅动画 opacity/translateY，使用核心
 * Animated + native driver 合规；后续新增手势拖拽、滚动联动的连续位移，
 * 必须改用 Reanimated（useSharedValue + Gesture + useAnimatedStyle）。
 */
export function AmbientGlow({
  strength = 'soft',
  source = STATIC_AMBIENT_SOURCE,
  scrollY,
  fadeDistance = DEFAULT_AMBIENT_FADE_DISTANCE,
}: AmbientGlowProps) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const gradient = useAmbientGradient(theme.mode, strength, source);
  const nextKey = layerKey(gradient);

  const [layers, setLayers] = useState<{ base: AmbientLayer; incoming: AmbientLayer | null }>(
    () => ({ base: { key: nextKey, gradient }, incoming: null }),
  );
  const incomingOpacity = useSharedValue(0);

  useEffect(() => {
    setLayers((prev) => {
      const target: AmbientLayer = { key: nextKey, gradient };
      if (reducedMotion) {
        if (prev.base.key === nextKey && !prev.incoming) return prev;
        return { base: target, incoming: null };
      }
      if (prev.base.key === nextKey || prev.incoming?.key === nextKey) return prev;
      return { base: prev.base, incoming: target };
    });
  }, [gradient, nextKey, reducedMotion]);

  const incomingKey = layers.incoming?.key ?? null;

  const promoteIncoming = useCallback((key: string) => {
    setLayers((prev) =>
      prev.incoming && prev.incoming.key === key ? { base: prev.incoming, incoming: null } : prev,
    );
  }, []);

  useEffect(() => {
    if (!incomingKey) return;
    incomingOpacity.value = 0;
    incomingOpacity.value = withTiming(1, { duration: AMBIENT_CROSSFADE_MS }, (finished) => {
      if (finished) runOnJS(promoteIncoming)(incomingKey);
    });
    return () => cancelAnimation(incomingOpacity);
  }, [incomingKey, incomingOpacity, promoteIncoming]);

  const incomingStyle = useAnimatedStyle(() => ({
    opacity: incomingOpacity.value,
  }));
  const scrollStyle = useAnimatedStyle(() => ({
    opacity: scrollY
      ? interpolate(scrollY.value, [0, Math.max(1, fadeDistance)], [1, 0], 'clamp')
      : 1,
  }));

  return (
    <Reanimated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.root, scrollStyle]}
    >
      <GradientLayer layer={layers.base} screenHeight={height} />
      {layers.incoming ? (
        <Reanimated.View style={[StyleSheet.absoluteFill, incomingStyle]}>
          <GradientLayer layer={layers.incoming} screenHeight={height} />
        </Reanimated.View>
      ) : null}
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
