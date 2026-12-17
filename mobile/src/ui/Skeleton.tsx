import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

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