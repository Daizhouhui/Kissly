import { StyleSheet, View } from 'react-native';

import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { SkeletonBlock } from './Skeleton';
import { useAppTheme } from './theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const TITLE_WIDTHS = ['88%', '74%', '92%', '66%', '84%'] as const;
const PODCAST_TITLE_WIDTHS = ['92%', '84%', '88%', '78%'] as const;
const DETAIL_WIDTHS = ['96%', '88%', '94%', '72%', '90%'] as const;

/** 频道页「播放列表」首屏骨架，与 126x71 缩略图的播放列表行对齐。 */
export function PlaylistListSkeleton({ count = 5 }: { count?: number }) {
  useI18n();
  const theme = useAppTheme();
  return (
    <View pointerEvents="none" accessibilityLabel={tr("正在加载播放列表")}>
      {Array.from({ length: count }, (_value, index) => (
        <View
          key={`playlist-skeleton-${index}`}
          style={[
            styles.playlistRow,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <SkeletonBlock style={styles.playlistThumb} />
          <View style={styles.flex}>
            <SkeletonBlock
              style={[
                styles.playlistTitle,
                { width: TITLE_WIDTHS[index % TITLE_WIDTHS.length] },
              ]}
            />
            <SkeletonBlock
              style={[
                styles.playlistTitle,
                { width: '54%', marginTop: 7 },
              ]}
            />
            <SkeletonBlock style={styles.playlistMeta} />
          </View>
          <SkeletonBlock style={styles.playlistChevron} />
        </View>
      ))}
    </View>
  );
}

/** 播客页「待听节目」首屏骨架，与 94x94 方形封面的节目卡片对齐。 */
export function PodcastListSkeleton({ count = 4 }: { count?: number }) {
  useI18n();
  const theme = useAppTheme();
  return (
    <View pointerEvents="none" accessibilityLabel={tr("正在加载播客列表")}>
      {Array.from({ length: count }, (_value, index) => (
        <View
          key={`podcast-skeleton-${index}`}
          style={[
            styles.podcastCard,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <SkeletonBlock style={styles.podcastThumb} />
          <View style={[styles.flex, { paddingTop: 2 }]}>
            <SkeletonBlock
              style={[
                styles.podcastTitle,
                { width: PODCAST_TITLE_WIDTHS[index % PODCAST_TITLE_WIDTHS.length] },
              ]}
            />
            <SkeletonBlock style={[styles.podcastTitle, { width: '64%', marginTop: 8 }]} />
            <SkeletonBlock style={styles.podcastSubtitle} />
            <SkeletonBlock style={styles.podcastMeta} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** 应用自检页首次运行时的结果列表骨架，与自检结果卡片对齐。 */
export function SelfCheckListSkeleton({ count = 5 }: { count?: number }) {
  useI18n();
  const theme = useAppTheme();
  return (
    <View
      pointerEvents="none"
      accessibilityLabel={tr("正在运行应用自检")}
      style={{ gap: 10 }}
    >
      {Array.from({ length: count }, (_value, index) => (
        <View
          key={`self-check-skeleton-${index}`}
          style={[
            styles.selfCheckCard,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <SkeletonBlock style={styles.selfCheckIcon} />
          <View style={styles.flex}>
            <View style={styles.selfCheckTitleRow}>
              <SkeletonBlock style={{ width: 96, height: 13, borderRadius: 6.5 }} />
              <SkeletonBlock style={{ width: 38, height: 11, borderRadius: 5.5 }} />
            </View>
            <SkeletonBlock
              style={[
                styles.selfCheckDetail,
                { width: DETAIL_WIDTHS[index % DETAIL_WIDTHS.length] },
              ]}
            />
            <SkeletonBlock style={[styles.selfCheckDetail, { width: '58%', marginTop: 6 }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minWidth: 0,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
  },
  playlistThumb: {
    width: 126,
    height: 71,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
  },
  playlistTitle: {
    height: 13,
    borderRadius: 6.5,
  },
  playlistMeta: {
    width: '42%',
    height: 10,
    borderRadius: 5,
    marginTop: 8,
  },
  playlistChevron: {
    width: 16,
    height: 16,
    borderRadius: RADIUS.pill,
  },
  podcastCard: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 11,
    marginTop: 10,
  },
  podcastThumb: {
    width: 94,
    height: 94,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
  },
  podcastTitle: {
    height: 13,
    borderRadius: 6.5,
  },
  podcastSubtitle: {
    width: '82%',
    height: 10,
    borderRadius: 5,
    marginTop: 8,
  },
  podcastMeta: {
    width: '54%',
    height: 10,
    borderRadius: 5,
    marginTop: 8,
  },
  selfCheckCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
  },
  selfCheckIcon: {
    width: 22,
    height: 22,
    borderRadius: RADIUS.pill,
  },
  selfCheckTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selfCheckDetail: {
    height: 10,
    borderRadius: 5,
    marginTop: 9,
  },
});