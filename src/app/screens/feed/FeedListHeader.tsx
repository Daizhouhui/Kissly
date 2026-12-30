import { Ionicons } from '@expo/vector-icons';
import type { ElementRef, RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { FeedFilter, VideoItem } from '@/src/core/library';
import type { DiscoverLayout } from '@/src/core/settings';
import type { TriggerRef } from '@/src/app/a11y/triggerRefs';
import { useI18n } from '@/src/app/i18n/useI18n';
import { relativeTime } from '@/src/app/format';
import { FONT_SIZE, space } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { Chip, IconButton } from '@/src/ui/components/index';
import { WatchingStackDeck } from './WatchingStackDeck';

const LAYOUT_ICON: Record<DiscoverLayout, keyof typeof Ionicons.glyphMap> = {
  list: 'list-outline',
  grid: 'grid-outline',
  large: 'albums-outline',
};

export type FeedListHeaderProps = {
  watching: VideoItem[];
  historyById: Map<string, { progress: number; resumeAt?: number }>;
  feedFilter: FeedFilter;
  onSelectFilter: (filter: FeedFilter) => void;
  layout: DiscoverLayout;
  layoutButtonRef: RefObject<ElementRef<typeof View> | null>;
  onToggleLayoutMenu: () => void;
  updatedAt?: number;
  onOpenVideo: (video: VideoItem) => void;
  onLongPressVideo?: (video: VideoItem) => void;
  triggerRefFor?: (videoId: string) => TriggerRef;
};

/**
 * 首页头部内容：继续观看叠放卡（无标题文字）+ 「全部 / 观看中」筛选行
 * + 右侧布局切换钮。分类词（Vlog/动画/音乐等）不在首页渲染，保留在订阅页。
 */
export function FeedListHeader({
  watching,
  historyById,
  feedFilter,
  onSelectFilter,
  layout,
  layoutButtonRef,
  onToggleLayoutMenu,
  updatedAt,
  onOpenVideo,
  onLongPressVideo,
  triggerRefFor,
}: FeedListHeaderProps) {
  const { t } = useI18n();
  const theme = useTheme();

  return (
    <View>
      {watching.length > 0 ? (
        <WatchingStackDeck
          watching={watching}
          historyById={historyById}
          onOpenVideo={onOpenVideo}
          onLongPressVideo={onLongPressVideo}
          triggerRefFor={triggerRefFor}
        />
      ) : null}
      <View style={styles.filterRow}>
        <Chip
          label={t('feed.filterAll')}
          selected={feedFilter === 'all'}
          onPress={() => onSelectFilter('all')}
          accessibilityLabel={t('feed.filterAll')}
        />
        <Chip
          label={t('feed.filterWatching')}
          selected={feedFilter === 'watching'}
          onPress={() => onSelectFilter('watching')}
          accessibilityLabel={t('feed.filterWatching')}
        />
        <View ref={layoutButtonRef} style={styles.layoutWrap}>
          <IconButton
            icon={LAYOUT_ICON[layout]}
            label={t('feed.layoutSwitch')}
            onPress={onToggleLayoutMenu}
          />
        </View>
      </View>
      {updatedAt ? (
        <Text style={[styles.updated, { color: theme.colors.textTertiary }]}>
          {t('feed.updatedAt', { time: relativeTime(updatedAt, t) })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    marginTop: space(4),
  },
  layoutWrap: { marginLeft: 'auto' },
  updated: { fontSize: FONT_SIZE.small, marginTop: space(2.5), marginBottom: space(0.5) },
});
