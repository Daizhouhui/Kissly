import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';

import type { AmbientGradient } from '../../core/foundation';
import { useReducedMotion } from '../../app/a11y/useReducedMotion';
import { hexWithAlpha, MOTION, type PlayerTheme } from './theme';

/** §7: 240–400ms 交叉淡入，氛围色随封面取色解析 / 主题变化时过渡。 */
export const AMBIENT_BACKDROP_CROSSFADE_MS = MOTION.ambient;

const GRADIENT_LOCATIONS: [number, number, number] = [0, 0.55, 1];

type AmbientLayer = { key: string; gradient: AmbientGradient };

function layerKey(gradient: AmbientGradient): string {
  return `${gradient.top}|${gradient.mid}|${gradient.base}|${gradient.heightRatio}`;
}

function GradientLayer({ layer }: { layer: AmbientLayer }) {
  return (
    <LinearGradient
      colors={[layer.gradient.top, layer.gradient.mid, layer.gradient.base]}
      locations={GRADIENT_LOCATIONS}
      style={styles.wash}
    />
  );
}

/**
 * 播放页的动态氛围背景：与首页共用「封面取色 → 钳制 → 氛围渐变」管线，
 * 渐变由上层（PlayerScreen）经 `useAmbientGradient` 解析后传入；取色失败 /
 * 离线时传入静态玫瑰兜底，首帧不被取色阻塞。
 *
 * 保留既有模糊封面层与向下淡出遮罩；氛围色变化走 240–400ms 交叉淡入，
 * 系统开启「减弱动效」时直接切换。纯装饰层：pointerEvents 关闭。
 */
export function AmbientBackdrop(props: {
  videoId: string;
  theme: PlayerTheme;
  gradient: AmbientGradient;
}) {
  const { videoId, theme, gradient } = props;
  const reducedMotion = useReducedMotion();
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
    incomingOpacity.value = withTiming(
      1,
      { duration: AMBIENT_BACKDROP_CROSSFADE_MS },
      (finished) => {
        if (finished) runOnJS(promoteIncoming)(incomingKey);
      },
    );
    return () => cancelAnimation(incomingOpacity);
  }, [incomingKey, incomingOpacity, promoteIncoming]);

  const incomingStyle = useAnimatedStyle(() => ({
    opacity: incomingOpacity.value,
  }));

  if (!videoId) return null;

  return (
    <View style={styles.root} pointerEvents="none" testID="ambient-backdrop">
      <GradientLayer layer={layers.base} />
      {layers.incoming ? (
        <Reanimated.View style={[StyleSheet.absoluteFill, incomingStyle]}>
          <GradientLayer layer={layers.incoming} />
        </Reanimated.View>
      ) : null}
      <Image
        source={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
        style={styles.image}
        contentFit="cover"
        blurRadius={32}
        recyclingKey={`ambient-${videoId}`}
        transition={220}
        accessibilityLabel=""
      />
      <LinearGradient
        style={styles.fade}
        colors={[
          hexWithAlpha(theme.colors.playerBg, 0),
          hexWithAlpha(theme.colors.playerBg, 0.4),
          theme.colors.playerBg,
        ]}
        locations={[0, 0.45, 0.85]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  wash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  image: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.22,
  },
  fade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
