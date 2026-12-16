import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { useAppTheme } from './theme';
import type { VideoCardVariant } from './VideoCard';

// Matches VideoCard's cover radius so the skeleton lines up with real cards.
const VIDEO_THUMBNAIL_RADIUS = 8;

/**
 * Placeholder list shown while the video feed has no items yet. Mirrors the
 * three VideoCard layouts (list / grid / large) and breathes with the same
 * opacity loop used by the player's caption skeleton.
 */
export function VideoListSkeleton({
  variant = 'list',
  count,
}: {
  variant?: VideoCardVariant;
  count?: number;
}) {
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const pulse = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.85,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
          isInteraction: false,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const bone = theme.dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
  const thumbWidth = Math.min(152, Math.max(124, width * 0.37));
  const gridCellWidth = Math.max(0, (width - 18 * 2 - 12) / 2);

  const boneStyle = (style: object) => [styles.bone, { backgroundColor: bone }, style];

  const meta = (marginTop: number, barWidth: number) => (
    <View style={[styles.meta, { marginTop }]}>
      <View
        style={[
          styles.bone,
          { width: 17, height: 17, borderRadius: RADIUS.pill, backgroundColor: bone },
        ]}
      />
      <View
        style={[
          styles.bone,
          { width: barWidth, height: 8, borderRadius: 4, backgroundColor: bone },
        ]}
      />
    </View>
  );

  if (variant === 'list') {
    const rows = count ?? 6;
    return (
      <Animated.View
        pointerEvents="none"
        accessibilityLabel="正在加载视频列表"
        style={{ opacity: pulse }}
      >
        {Array.from({ length: rows }, (_value, index) => (
          <View key={`video-skeleton-${index}`} style={styles.listRow}>
            <View
              style={[
                styles.bone,
                {
                  width: thumbWidth,
                  aspectRatio: 16 / 9,
                  borderRadius: VIDEO_THUMBNAIL_RADIUS,
                  ...CONTINUOUS_CORNER,
                  backgroundColor: bone,
                },
              ]}
            />
            <View style={{ flex: 1, minWidth: 0, paddingTop: 1 }}>
              <View style={boneStyle({ width: '94%', height: 12, borderRadius: 6 })} />
              <View
                style={boneStyle({
                  width: '70%',
                  height: 12,
                  borderRadius: 6,
                  marginTop: 9,
                })}
              />
              {meta(12, 64)}
            </View>
          </View>
        ))}
      </Animated.View>
    );
  }

  if (variant === 'grid') {
    const cells = count ?? 6;
    return (
      <Animated.View
        pointerEvents="none"
        accessibilityLabel="正在加载视频列表"
        style={{ opacity: pulse, flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 }}
      >
        {Array.from({ length: cells }, (_value, index) => (
          <View
            key={`video-skeleton-${index}`}
            style={[styles.gridCell, { width: gridCellWidth }]}
          >
            <View
              style={[
                styles.bone,
                {
                  width: '100%',
                  aspectRatio: 16 / 9,
                  borderRadius: VIDEO_THUMBNAIL_RADIUS,
                  ...CONTINUOUS_CORNER,
                  backgroundColor: bone,
                },
              ]}
            />
            <View style={boneStyle({ width: '92%', height: 11, borderRadius: 5.5, marginTop: 9 })} />
            <View
              style={boneStyle({
                width: '64%',
                height: 11,
                borderRadius: 5.5,
                marginTop: 8,
              })}
            />
            {meta(10, 52)}
          </View>
        ))}
      </Animated.View>
    );
  }

  const cards = count ?? 3;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLabel="正在加载视频列表"
      style={{ opacity: pulse }}
    >
      {Array.from({ length: cards }, (_value, index) => (
        <View key={`video-skeleton-${index}`} style={styles.largeCard}>
          <View
            style={[
              styles.bone,
              {
                width: '100%',
                aspectRatio: 16 / 9,
                borderRadius: VIDEO_THUMBNAIL_RADIUS,
                ...CONTINUOUS_CORNER,
                backgroundColor: bone,
              },
            ]}
          />
          <View style={boneStyle({ width: '86%', height: 14, borderRadius: 7, marginTop: 11 })} />
          <View
            style={boneStyle({
              width: '58%',
              height: 14,
              borderRadius: 7,
              marginTop: 9,
            })}
          />
          {meta(12, 72)}
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bone: {
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 9,
  },
  gridCell: {
    paddingVertical: 6,
  },
  largeCard: {
    paddingVertical: 10,
    width: '100%',
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});