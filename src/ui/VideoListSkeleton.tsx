import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { SkeletonBlock } from './Skeleton';
import type { VideoCardVariant } from './VideoCard';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


// Matches VideoCard's cover radius so the skeleton lines up with real cards.
const VIDEO_THUMBNAIL_RADIUS = 8;

/**
 * Placeholder list shown while the video feed has no items yet. Mirrors the
 * three VideoCard layouts (list / grid / large) and uses the shared shimmer.
 */
export function VideoListSkeleton({
  variant = 'list',
  count,
}: {
  variant?: VideoCardVariant;
  count?: number;
}) {
  const { width } = useWindowDimensions();
  const thumbWidth = Math.min(152, Math.max(124, width * 0.37));
  const gridCellWidth = Math.max(0, (width - 18 * 2 - 12) / 2);

  const meta = (marginTop: number, barWidth: number) => (
    <View style={[styles.meta, { marginTop }]}>
      <SkeletonBlock style={{ width: 17, height: 17, borderRadius: RADIUS.pill }} />
      <SkeletonBlock style={{ width: barWidth, height: 8, borderRadius: 4 }} />
    </View>
  );

  if (variant === 'list') {
    const rows = count ?? 6;
    return (
      <View pointerEvents="none" accessibilityLabel={tr("正在加载视频列表")}>
        {Array.from({ length: rows }, (_value, index) => (
          <View key={`video-skeleton-${index}`} style={styles.listRow}>
            <SkeletonBlock
              style={{
                width: thumbWidth,
                aspectRatio: 16 / 9,
                borderRadius: VIDEO_THUMBNAIL_RADIUS,
                ...CONTINUOUS_CORNER,
              }}
            />
            <View style={{ flex: 1, minWidth: 0, paddingTop: 1 }}>
              <SkeletonBlock style={{ width: '94%', height: 12, borderRadius: 6 }} />
              <SkeletonBlock
                style={{
                  width: '70%',
                  height: 12,
                  borderRadius: 6,
                  marginTop: 9,
                }}
              />
              {meta(12, 64)}
            </View>
          </View>
        ))}
      </View>
    );
  }

  if (variant === 'grid') {
    const cells = count ?? 6;
    return (
      <View
        pointerEvents="none"
        accessibilityLabel={tr("正在加载视频列表")}
        style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 }}
      >
        {Array.from({ length: cells }, (_value, index) => (
          <View
            key={`video-skeleton-${index}`}
            style={[styles.gridCell, { width: gridCellWidth }]}
          >
            <SkeletonBlock
              style={{
                width: '100%',
                aspectRatio: 16 / 9,
                borderRadius: VIDEO_THUMBNAIL_RADIUS,
                ...CONTINUOUS_CORNER,
              }}
            />
            <SkeletonBlock
              style={{ width: '92%', height: 11, borderRadius: 5.5, marginTop: 9 }}
            />
            <SkeletonBlock
              style={{
                width: '64%',
                height: 11,
                borderRadius: 5.5,
                marginTop: 8,
              }}
            />
            {meta(10, 52)}
          </View>
        ))}
      </View>
    );
  }

  const cards = count ?? 3;
  return (
    <View pointerEvents="none" accessibilityLabel={tr("正在加载视频列表")}>
      {Array.from({ length: cards }, (_value, index) => (
        <View key={`video-skeleton-${index}`} style={styles.largeCard}>
          <SkeletonBlock
            style={{
              width: '100%',
              aspectRatio: 16 / 9,
              borderRadius: VIDEO_THUMBNAIL_RADIUS,
              ...CONTINUOUS_CORNER,
            }}
          />
          <SkeletonBlock
            style={{ width: '86%', height: 14, borderRadius: 7, marginTop: 11 }}
          />
          <SkeletonBlock
            style={{
              width: '58%',
              height: 14,
              borderRadius: 7,
              marginTop: 9,
            }}
          />
          {meta(12, 72)}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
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