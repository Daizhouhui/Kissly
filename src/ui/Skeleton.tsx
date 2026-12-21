import { LinearGradient } from 'expo-linear-gradient';
import { ReactNode, useEffect, useState } from 'react';
import {
  Animated,
  DimensionValue,
  Easing,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { useAppTheme } from './theme';

const SHIMMER_DURATION = 1200;
const sharedShimmer = new Animated.Value(0);
let shimmerUsers = 0;
let shimmerLoop: Animated.CompositeAnimation | null = null;

function startShimmerLoop() {
  if (shimmerLoop) return;
  sharedShimmer.setValue(0);
  shimmerLoop = Animated.loop(
    Animated.timing(sharedShimmer, {
      toValue: 1,
      duration: SHIMMER_DURATION,
      easing: Easing.linear,
      useNativeDriver: true,
      isInteraction: false,
    })
  );
  shimmerLoop.start();
}

function stopShimmerLoop() {
  shimmerLoop?.stop();
  shimmerLoop = null;
  sharedShimmer.setValue(0);
}

function useShimmerProgress() {
  useEffect(() => {
    shimmerUsers += 1;
    if (shimmerUsers === 1) startShimmerLoop();
    return () => {
      shimmerUsers -= 1;
      if (shimmerUsers <= 0) {
        shimmerUsers = 0;
        stopShimmerLoop();
      }
    };
  }, []);
  return sharedShimmer;
}

/**
 * 灰色骨架底块 + 从左向右循环扫过的白色半透明流光。
 * 所有骨架共用同一条 Animation 时钟，挂在页面上的多个块保持同步且不会各自启动循环。
 */
export function SkeletonBlock({
  style,
  baseColor,
  highlightColor = 'rgba(255,255,255,0.42)',
}: {
  style?: StyleProp<ViewStyle>;
  baseColor?: string;
  highlightColor?: string;
}) {
  const theme = useAppTheme();
  const progress = useShimmerProgress();
  const [width, setWidth] = useState(0);

  const base = baseColor ?? (theme.dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)');
  const bandWidth = Math.max(48, width * 0.55);
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-bandWidth, width + 12],
  });

  const handleLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width;
    if (Math.abs(next - width) > 0.5) setWidth(next);
  };

  return (
    <View
      onLayout={handleLayout}
      style={[styles.block, { backgroundColor: base }, style]}
    >
      {width > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.band,
            { width: bandWidth, transform: [{ translateX }] },
          ]}
        >
          <LinearGradient
            colors={['rgba(255,255,255,0)', highlightColor, 'rgba(255,255,255,0)']}
            locations={[0, 0.5, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.gradient}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** 单行文字骨架：默认两端半圆胶囊，按高度自动取圆角。 */
export function SkeletonLine({
  width = '100%',
  height = 12,
  radius,
  marginTop,
  opacity,
  baseColor,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  marginTop?: number;
  opacity?: number;
  baseColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <SkeletonBlock
      baseColor={baseColor}
      style={[
        {
          width,
          height,
          borderRadius: radius ?? height / 2,
          marginTop,
          opacity,
        },
        style,
      ]}
    />
  );
}

export type SkeletonLineItem = {
  width?: DimensionValue;
  height?: number;
  opacity?: number;
};

/**
 * 多行文字骨架：传入宽度数组或带高度的行配置，统一控制行距、圆角与呼吸透明度。
 * 例：`<SkeletonLines lines={['92%', '78%', '56%']} />`
 */
export function SkeletonLines({
  lines,
  height = 12,
  gap = 8,
  radius,
  opacity,
  baseColor,
  style,
}: {
  lines: ReadonlyArray<DimensionValue | SkeletonLineItem>;
  height?: number;
  gap?: number;
  radius?: number;
  opacity?: number;
  baseColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ gap }, style]}>
      {lines.map((line, index) => {
        const item: SkeletonLineItem =
          typeof line === 'object' && line !== null ? line : { width: line };
        const lineHeight = item.height ?? height;
        return (
          <SkeletonLine
            key={`skeleton-line-${index}`}
            width={item.width ?? '100%'}
            height={lineHeight}
            radius={radius ?? lineHeight / 2}
            opacity={item.opacity ?? opacity}
            baseColor={baseColor}
          />
        );
      })}
    </View>
  );
}

/** 媒体骨架：缩略图 / 封面 / 播放列表封面，可传固定宽高或宽高比。 */
export function SkeletonMedia({
  width,
  height,
  aspectRatio,
  radius = RADIUS.control,
  style,
  baseColor,
}: {
  width?: DimensionValue;
  height?: number;
  aspectRatio?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  baseColor?: string;
}) {
  return (
    <SkeletonBlock
      baseColor={baseColor}
      style={[
        {
          width,
          height,
          aspectRatio,
          borderRadius: radius,
          ...CONTINUOUS_CORNER,
        },
        style,
      ]}
    />
  );
}

/** 圆形骨架：头像、图标、状态圆点。 */
export function SkeletonCircle({
  size,
  style,
  baseColor,
}: {
  size: number;
  style?: StyleProp<ViewStyle>;
  baseColor?: string;
}) {
  return (
    <SkeletonBlock
      baseColor={baseColor}
      style={[{ width: size, height: size, borderRadius: size / 2 }, style]}
    />
  );
}

/** 卡片容器骨架：统一主题卡片底色、描边、圆角和连续圆角，内部直接放原语。 */
export function SkeletonSurface({
  children,
  style,
  padding = 12,
  gap,
  bordered = true,
  accessibilityLabel,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  gap?: number;
  bordered?: boolean;
  accessibilityLabel?: string;
}) {
  const theme = useAppTheme();
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          padding,
          gap,
          backgroundColor: theme.colors.card,
          borderRadius: RADIUS.card,
          ...CONTINUOUS_CORNER,
        },
        bordered && {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    overflow: 'hidden',
  },
  band: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  gradient: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
});