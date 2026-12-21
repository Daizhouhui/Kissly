import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import {
  SkeletonCircle,
  SkeletonLine,
  SkeletonLines,
  SkeletonMedia,
  SkeletonSurface,
} from './Skeleton';
import { useAppTheme } from './theme';
import type { VideoCardVariant } from './VideoCard';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


// Matches VideoCard's cover radius so the skeleton lines up with real cards.
const VIDEO_THUMBNAIL_RADIUS = 8;
const TITLE_WIDTHS = ['54%', '46%', '62%', '50%', '58%', '44%'] as const;
const META_WIDTHS = ['72%', '64%', '78%', '60%', '68%', '56%'] as const;
const PLAYLIST_TITLE_WIDTHS = ['88%', '74%', '92%', '66%', '84%'] as const;
const PODCAST_TITLE_WIDTHS = ['92%', '84%', '88%', '78%'] as const;
const DETAIL_WIDTHS = ['96%', '88%', '94%', '72%', '90%'] as const;

/**
 * 视频列表骨架：镜像 VideoCard 的 list / grid / large 三种布局。
 * 首页视频流、频道页视频列表、播放列表弹窗共用。
 */
export function VideoListSkeleton({
  variant = 'list',
  count,
}: {
  variant?: VideoCardVariant;
  count?: number;
}) {
  useI18n();
  const { width } = useWindowDimensions();
  const thumbWidth = Math.min(152, Math.max(124, width * 0.37));
  const gridCellWidth = Math.max(0, (width - 18 * 2 - 12) / 2);

  const meta = (marginTop: number, barWidth: number) => (
    <View style={[styles.meta, { marginTop }]}>
      <SkeletonCircle size={17} />
      <SkeletonLine width={barWidth} height={8} radius={4} />
    </View>
  );

  if (variant === 'list') {
    const rows = count ?? 6;
    return (
      <View pointerEvents="none" accessibilityLabel={tr("正在加载视频列表")}>
        {Array.from({ length: rows }, (_value, index) => (
          <View key={`video-skeleton-${index}`} style={styles.listRow}>
            <SkeletonMedia
              width={thumbWidth}
              aspectRatio={16 / 9}
              radius={VIDEO_THUMBNAIL_RADIUS}
            />
            <View style={{ flex: 1, minWidth: 0, paddingTop: 1 }}>
              <SkeletonLines
                lines={[
                  { width: '94%', height: 12 },
                  { width: '70%', height: 12 },
                ]}
                gap={9}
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
            <SkeletonMedia width="100%" aspectRatio={16 / 9} radius={VIDEO_THUMBNAIL_RADIUS} />
            <SkeletonLines
              lines={[
                { width: '92%', height: 11 },
                { width: '64%', height: 11 },
              ]}
              gap={8}
              style={{ marginTop: 9 }}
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
          <SkeletonMedia width="100%" aspectRatio={16 / 9} radius={VIDEO_THUMBNAIL_RADIUS} />
          <SkeletonLines
            lines={[
              { width: '86%', height: 14 },
              { width: '58%', height: 14 },
            ]}
            gap={9}
            style={{ marginTop: 11 }}
          />
          {meta(12, 72)}
        </View>
      ))}
    </View>
  );
}

/** 搜索 YouTube 页的推荐频道 / 搜索结果骨架，与带简介的频道行对齐。 */
export function RecommendationListSkeleton({ count = 6 }: { count?: number }) {
  useI18n();
  const theme = useAppTheme();
  return (
    <View pointerEvents="none" accessibilityLabel={tr("正在加载频道列表")}>
      {Array.from({ length: count }, (_value, index) => (
        <View
          key={`recommendation-skeleton-${index}`}
          style={[
            styles.recommendationRow,
            {
              borderBottomWidth: index === count - 1 ? 0 : StyleSheet.hairlineWidth,
              borderBottomColor: theme.colors.border,
            },
          ]}
        >
          <SkeletonCircle size={56} />
          <View style={styles.flex}>
            <SkeletonLines
              lines={[
                { width: TITLE_WIDTHS[index % TITLE_WIDTHS.length], height: 15 },
                { width: META_WIDTHS[index % META_WIDTHS.length], height: 11 },
                { width: '96%', height: 10 },
                { width: '72%', height: 10 },
              ]}
              gap={7}
            />
          </View>
          <SkeletonCircle size={34} />
        </View>
      ))}
    </View>
  );
}

/** 全部频道列表刚进入时的骨架，与 74dp 的订阅行对齐。 */
export function SubscriptionListSkeleton({ count = 8 }: { count?: number }) {
  useI18n();
  const theme = useAppTheme();
  return (
    <SkeletonSurface
      padding={0}
      style={styles.subscriptionCard}
      accessibilityLabel={tr("正在加载全部频道")}
    >
      <View pointerEvents="none">
        {Array.from({ length: count }, (_value, index) => (
          <View
            key={`subscription-skeleton-${index}`}
            style={[
              styles.subscriptionRow,
              {
                borderBottomWidth: index === count - 1 ? 0 : StyleSheet.hairlineWidth,
                borderBottomColor: theme.colors.border,
              },
            ]}
          >
            <SkeletonCircle size={54} />
            <View style={styles.flex}>
              <SkeletonLines
                lines={[
                  { width: TITLE_WIDTHS[index % TITLE_WIDTHS.length], height: 15 },
                  { width: META_WIDTHS[index % META_WIDTHS.length], height: 10 },
                ]}
                gap={7}
              />
            </View>
            <SkeletonCircle size={26} />
          </View>
        ))}
      </View>
    </SkeletonSurface>
  );
}

/** 频道页「播放列表」首屏骨架，与 126x71 缩略图的播放列表行对齐。 */
export function PlaylistListSkeleton({ count = 5 }: { count?: number }) {
  useI18n();
  return (
    <View pointerEvents="none" accessibilityLabel={tr("正在加载播放列表")}>
      {Array.from({ length: count }, (_value, index) => (
        <SkeletonSurface
          key={`playlist-skeleton-${index}`}
          padding={10}
          gap={12}
          style={styles.playlistRow}
        >
          <SkeletonMedia width={126} height={71} radius={RADIUS.control} />
          <View style={styles.flex}>
            <SkeletonLines
              lines={[
                { width: PLAYLIST_TITLE_WIDTHS[index % PLAYLIST_TITLE_WIDTHS.length], height: 13 },
                { width: '54%', height: 13 },
                { width: '42%', height: 10 },
              ]}
              gap={7}
            />
          </View>
          <SkeletonCircle size={16} />
        </SkeletonSurface>
      ))}
    </View>
  );
}

/** 播客页「待听节目」首屏骨架，与 94x94 方形封面的节目卡片对齐。 */
export function PodcastListSkeleton({ count = 4 }: { count?: number }) {
  useI18n();
  return (
    <View pointerEvents="none" accessibilityLabel={tr("正在加载播客列表")}>
      {Array.from({ length: count }, (_value, index) => (
        <SkeletonSurface
          key={`podcast-skeleton-${index}`}
          padding={11}
          gap={12}
          style={styles.podcastCard}
        >
          <SkeletonMedia width={94} height={94} radius={RADIUS.control} />
          <View style={[styles.flex, { paddingTop: 2 }]}>
            <SkeletonLines
              lines={[
                { width: PODCAST_TITLE_WIDTHS[index % PODCAST_TITLE_WIDTHS.length], height: 13 },
                { width: '64%', height: 13 },
                { width: '82%', height: 10 },
                { width: '54%', height: 10 },
              ]}
              gap={8}
            />
          </View>
        </SkeletonSurface>
      ))}
    </View>
  );
}

/** 应用自检页首次运行时的结果列表骨架，与自检结果卡片对齐。 */
export function SelfCheckListSkeleton({ count = 5 }: { count?: number }) {
  useI18n();
  return (
    <View
      pointerEvents="none"
      accessibilityLabel={tr("正在运行应用自检")}
      style={{ gap: 10 }}
    >
      {Array.from({ length: count }, (_value, index) => (
        <SkeletonSurface
          key={`self-check-skeleton-${index}`}
          padding={14}
          gap={12}
          style={{ flexDirection: 'row', alignItems: 'flex-start' }}
        >
          <SkeletonCircle size={22} />
          <View style={styles.flex}>
            <View style={styles.selfCheckTitleRow}>
              <SkeletonLine width={96} height={13} />
              <SkeletonLine width={38} height={11} />
            </View>
            <SkeletonLines
              lines={[
                { width: DETAIL_WIDTHS[index % DETAIL_WIDTHS.length], height: 10 },
                { width: '58%', height: 10 },
              ]}
              gap={6}
              style={{ marginTop: 9 }}
            />
          </View>
        </SkeletonSurface>
      ))}
    </View>
  );
}

/** 频道页简介异步加载占位，避免简介到位时头部高度跳动。 */
export function ChannelDescriptionSkeleton() {
  useI18n();
  return (
    <View
      pointerEvents="none"
      accessibilityLabel={tr("正在加载频道简介")}
      style={{ marginTop: 12 }}
    >
      <SkeletonLines
        lines={['76%', '52%']}
        height={10}
        gap={7}
        style={{ width: '100%', alignItems: 'center' }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minWidth: 0,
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
  recommendationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 13,
  },
  subscriptionCard: {
    overflow: 'hidden',
  },
  subscriptionRow: {
    height: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    ...CONTINUOUS_CORNER,
  },
  podcastCard: {
    flexDirection: 'row',
    marginTop: 10,
    ...CONTINUOUS_CORNER,
  },
  selfCheckTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});