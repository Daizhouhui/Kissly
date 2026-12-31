import { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Reanimated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ok } from '@/src/core/foundation';
import {
  continueListeningList,
  filterPodcastByChannel,
  podcastChannelOptions,
  type VideoItem,
} from '@/src/core/library';
import { useI18n } from '@/src/app/i18n/useI18n';
import { feed, learning, subscriptions } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import {
  displayTitle,
  useTranslatedTitles,
  type TranslatedTitles,
} from '@/src/app/hooks/useTranslatedTitles';
import { useScrollToTopEvent } from '@/src/app/nav/tabScrollToTop';
import { addSubscriptionHref, asHref, channelHref, playerHref } from '@/src/app/nav/routes';
import { formatPercent } from '@/src/app/format';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  Chip,
  EmptyState,
  ErrorState,
  SectionTitle,
  Skeleton,
  SkeletonList,
  pressFeedback,
} from '@/src/ui/components/index';
import { VideoCard } from '@/src/app/screens/shared/VideoCard';
import { VideoActionSheet } from '@/src/app/screens/shared/VideoActionSheet';
import { useVideoActions } from '@/src/app/screens/shared/useVideoActions';
import type { VideoPanelEntity } from '@/src/app/screens/shared/videoActions';
import { useTriggerRefs, type TriggerRef } from '@/src/app/a11y/triggerRefs';
import { selectionHaptic } from '@/src/app/platform/haptics';
import type { AmbientSource } from '@/src/ui/theme/useAmbientGradient';
import { RootBackground, type AmbientConfig } from '@/src/ui/root-background';

const PODCAST_AMBIENT_FADE_DISTANCE = 240;

type PodcastListItem =
  { kind: 'header' } | { kind: 'deck' } | { kind: 'episode'; episode: VideoItem };

type PodcastRowViewProps = {
  item: VideoItem;
  translated: TranslatedTitles;
  progress: number | undefined;
  onOpenVideo: (video: VideoItem) => void;
  onLongPress: () => void;
  triggerRef?: TriggerRef;
};

const PodcastRowView = memo(function PodcastRowView({
  item,
  translated,
  progress,
  onOpenVideo,
  onLongPress,
  triggerRef,
}: PodcastRowViewProps) {
  const title = displayTitle(item.title, translated);
  return (
    <VideoCard
      thumbShape="square"
      video={{
        videoId: item.videoId,
        title: title.primary,
        secondaryTitle: title.secondary,
        channelTitle: item.channelTitle,
        thumbnail: item.thumbnail,
        duration: item.duration,
        progress,
        published: item.published,
      }}
      onPress={() => onOpenVideo(item)}
      onLongPress={onLongPress}
      triggerRef={triggerRef}
    />
  );
});

const PodcastHeaderRow = memo(function PodcastHeaderRow({
  variant,
}: {
  variant: 'sticky' | 'plain';
}) {
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const sticky = variant === 'sticky';
  return (
    <View
      testID="podcast-sticky-header"
      style={[
        sticky ? styles.stickyHeader : styles.header,
        {
          paddingTop: insets.top + 8,
          backgroundColor: sticky ? theme.colors.background : undefined,
          borderBottomColor: theme.colors.border,
          borderBottomWidth: sticky ? StyleSheet.hairlineWidth : 0,
        },
      ]}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>
        {t('podcast.title')}
      </Text>
      <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
        {t('podcast.subtitle')}
      </Text>
    </View>
  );
});

/** 首屏加载骨架：头部标题行由外层 plain 行保留，下方为 deck/chips 占位 + 方形缩略行骨架。 */
const PodcastSkeleton = memo(function PodcastSkeleton() {
  return (
    <View style={styles.skeletonContent}>
      <View style={styles.deckSkeleton}>
        <Skeleton width="42%" height={14} radius={7} />
        <View style={styles.deckRow}>
          <Skeleton width="48%" height={64} radius={18} />
          <Skeleton width="48%" height={64} radius={18} />
        </View>
        <Skeleton width={96} height={30} radius={999} />
      </View>
      <SkeletonList variant="squareRow" count={6} />
    </View>
  );
});

export default function PodcastScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<PodcastListItem>>(null);
  const scrollY = useSharedValue(0);
  const onListScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const [channelFilter, setChannelFilter] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Refreshing re-entry guard: a second pull-to-refresh must not stack on the
  // in-flight podcast load.
  const refreshingRef = useRef(false);
  const { getRef, setRef } = useTriggerRefs();

  const subs = useAsyncResource(() => subscriptions.list(), []);
  const history = useAsyncResource(() => learning.history.list(), []);
  const favorites = useAsyncResource(() => learning.favorites.list(), []);
  const favoriteIds = useMemo(() => {
    const ids = new Set<string>();
    if (favorites.state.status === 'data') {
      for (const item of favorites.state.value) ids.add(item.videoId);
    }
    return ids;
  }, [favorites.state]);
  const channelIds =
    subs.state.status === 'data' ? subs.state.value.map((item) => item.channelId) : [];
  const channelKey = channelIds.join(',');
  const podcast = useAsyncResource(async () => {
    if (!channelKey) return ok([] as VideoItem[]);
    return feed.loadPodcastFeed({ channelIds: channelKey.split(',') });
  }, [channelKey]);

  const scrollToTop = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);
  useScrollToTopEvent('podcast', scrollToTop);

  const historyItems = useMemo(
    () => (history.state.status === 'data' ? history.state.value : []),
    [history.state],
  );
  const historyById = useMemo(
    () => new Map(historyItems.map((item) => [item.videoId, item])),
    [historyItems],
  );
  const episodes = useMemo(
    () => (podcast.state.status === 'data' ? podcast.state.value : []),
    [podcast.state],
  );
  const channelOptions = useMemo(() => podcastChannelOptions(episodes), [episodes]);
  const visibleEpisodes = useMemo(
    () => filterPodcastByChannel(episodes, channelFilter),
    [episodes, channelFilter],
  );
  const continueListening = useMemo(() => continueListeningList(historyItems), [historyItems]);
  const translated = useTranslatedTitles(visibleEpisodes.map((item) => item.title));

  // 列表行结构：0=标题+副标题（sticky 吸顶），1=继续收听 deck + 频道 chips（随内容滚走），其后为节目行。
  const listData = useMemo<PodcastListItem[]>(
    () => [
      { kind: 'header' },
      { kind: 'deck' },
      ...visibleEpisodes.map((episode) => ({ kind: 'episode' as const, episode })),
    ],
    [visibleEpisodes],
  );

  // §7 dynamic ambient (strong): first podcast cover, else first continue-listening cover.
  const ambientSource = useMemo<AmbientSource>(() => {
    const first = visibleEpisodes[0] ?? continueListening[0];
    if (first?.thumbnail) {
      return { kind: 'cover', coverUri: first.thumbnail, cacheKey: `video:${first.videoId}` };
    }
    return { kind: 'static' };
  }, [visibleEpisodes, continueListening]);
  const ambientConfig = useMemo<AmbientConfig>(
    () => ({
      source: ambientSource,
      strength: 'strong',
      scrollY,
      fadeDistance: PODCAST_AMBIENT_FADE_DISTANCE,
    }),
    [ambientSource, scrollY],
  );

  const openVideo = useCallback(
    (video: VideoItem) => {
      const resume = historyById.get(video.videoId)?.resumeAt;
      router.push(
        asHref(
          playerHref({
            videoId: video.videoId,
            title: video.title,
            author: video.channelTitle,
            poster: video.thumbnail,
            startAt: resume && resume > 0 ? String(Math.floor(resume)) : undefined,
          }),
        ),
      );
    },
    [historyById, router],
  );

  const [panelEntity, setPanelEntity] = useState<VideoPanelEntity | null>(null);

  const fallbackEntity: VideoPanelEntity = {
    kind: 'video',
    video: { videoId: '', title: '', channelTitle: '', channelId: '', published: 0, thumbnail: '' },
    isFavorite: false,
  };

  const { actions, dispatch } = useVideoActions({
    entity: panelEntity ?? fallbackEntity,
    onFavoriteChanged: () => {
      void favorites.reload();
    },
    onHistoryChanged: () => {
      void history.reload();
    },
    onOpenChannel: (entity) => {
      if (entity.kind !== 'video' || !entity.video.channelId) return;
      router.push(
        asHref(
          channelHref({ channelId: entity.video.channelId, title: entity.video.channelTitle }),
        ),
      );
    },
  });

  const panelTitle = panelEntity ? panelEntity.video.title : undefined;

  const onRefresh = async () => {
    if (!channelIds.length || refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    const result = await feed.loadPodcastFeed({ channelIds, force: true });
    refreshingRef.current = false;
    setRefreshing(false);
    if (result.ok) podcast.setData(result.value);
    else toast.error(t('podcast.errorTitle'));
  };

  const renderDeckHeader = useCallback(
    () => (
      <View>
        {continueListening.length > 0 ? (
          <View>
            <SectionTitle title={t('podcast.continueListening')} />
            <ScrollView
              testID="podcast-continue-row"
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.continueRow}
            >
              {continueListening.map((item) => {
                const percent = formatPercent(item.progress);
                const handleLongPress = () => {
                  selectionHaptic();
                  setPanelEntity({ kind: 'history', video: item });
                };
                return (
                  <Pressable
                    key={item.videoId}
                    ref={setRef(item.videoId)}
                    onPress={() =>
                      router.push(
                        asHref(
                          playerHref({
                            videoId: item.videoId,
                            title: item.title,
                            author: item.author,
                            poster: item.thumbnail,
                            startAt: item.resumeAt ? String(Math.floor(item.resumeAt)) : undefined,
                          }),
                        ),
                      )
                    }
                    onLongPress={handleLongPress}
                    accessibilityRole="button"
                    accessibilityLabel={t('a11y.continueWatchingCard', {
                      title: item.title,
                      percent,
                    })}
                    accessibilityActions={[{ name: 'longPress', label: t('a11y.videoActions') }]}
                    onAccessibilityAction={(event) => {
                      if (event.nativeEvent.actionName === 'longPress') handleLongPress();
                    }}
                    style={({ pressed }) => [
                      styles.continueCard,
                      { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
                      pressFeedback(pressed, 0.98),
                    ]}
                  >
                    <Text
                      numberOfLines={2}
                      style={[styles.continueTitle, { color: theme.colors.text }]}
                    >
                      {item.title}
                    </Text>
                    <Text style={[styles.continueMeta, { color: theme.colors.textTertiary }]}>
                      {t('podcast.listened', { percent })}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
        {channelOptions.length > 1 ? (
          <ScrollView
            testID="podcast-chips-row"
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            <Chip
              label={t('podcast.allChannels')}
              selected={channelFilter === null}
              accessibilityLabel={t('a11y.channelChipAll')}
              onPress={() => setChannelFilter(null)}
            />
            {channelOptions.map((option) => {
              const selected = channelFilter === option.id;
              return (
                <Chip
                  key={option.id}
                  label={option.title}
                  selected={selected}
                  accessibilityLabel={t('a11y.channelChip', { title: option.title })}
                  onPress={() => setChannelFilter(selected ? null : option.id)}
                />
              );
            })}
          </ScrollView>
        ) : null}
        <SectionTitle
          title={t('podcast.episodesTitle')}
          right={
            <Text style={[styles.count, { color: theme.colors.textTertiary }]}>
              {t('podcast.count', { count: visibleEpisodes.length })}
            </Text>
          }
        />
      </View>
    ),
    [continueListening, channelOptions, channelFilter, visibleEpisodes, theme, router, t, setRef],
  );

  const renderItem = useCallback(
    ({ item }: { item: PodcastListItem }) => {
      if (item.kind === 'header') return <PodcastHeaderRow variant="sticky" />;
      if (item.kind === 'deck') return renderDeckHeader();
      return (
        <PodcastRowView
          item={item.episode}
          translated={translated}
          progress={historyById.get(item.episode.videoId)?.progress}
          onOpenVideo={openVideo}
          triggerRef={getRef(item.episode.videoId)}
          onLongPress={() =>
            setPanelEntity({
              kind: 'video',
              video: item.episode,
              isFavorite: favoriteIds.has(item.episode.videoId),
            })
          }
        />
      );
    },
    [translated, historyById, openVideo, favoriteIds, renderDeckHeader, getRef],
  );

  const body = () => {
    if (subs.state.status === 'loading' || podcast.state.status === 'loading')
      return <PodcastSkeleton />;
    if (subs.state.status === 'error')
      return <ErrorState error={subs.state.error} onRetry={subs.reload} />;
    if (podcast.state.status === 'error') {
      return (
        <ErrorState
          error={podcast.state.error}
          title={t('podcast.errorTitle')}
          onRetry={podcast.reload}
        />
      );
    }
    if (channelIds.length === 0) {
      return (
        <EmptyState
          icon="mic-outline"
          title={t('podcast.emptyTitle')}
          body={t('podcast.emptyBody')}
          actionLabel={t('podcast.emptyAction')}
          onAction={() => router.push(asHref(addSubscriptionHref()))}
        />
      );
    }
    if (visibleEpisodes.length === 0) {
      return (
        <EmptyState
          icon="mic-outline"
          title={channelFilter ? t('podcast.emptyChannel') : t('podcast.emptyTitle')}
          body={channelFilter ? t('podcast.emptyChannelBody') : t('podcast.emptyBody')}
          actionLabel={channelFilter ? t('podcast.allChannels') : t('podcast.emptyAction')}
          onAction={() =>
            channelFilter ? setChannelFilter(null) : router.push(asHref(addSubscriptionHref()))
          }
        />
      );
    }
    return (
      <Reanimated.FlatList
        ref={listRef}
        testID="podcast-episode-list"
        data={listData}
        keyExtractor={(item) =>
          item.kind === 'episode' ? item.episode.videoId : `podcast-${item.kind}`
        }
        stickyHeaderIndices={[0]}
        renderItem={renderItem}
        onScroll={onListScroll}
        scrollEventThrottle={16}
        ListFooterComponent={
          <Text style={[styles.footer, { color: theme.colors.textTertiary }]}>
            {t('common.endOfList')}
          </Text>
        }
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        contentContainerStyle={[styles.listContent, { paddingBottom: 110 + insets.bottom }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    );
  };

  const showList =
    subs.state.status === 'data' &&
    podcast.state.status === 'data' &&
    channelIds.length > 0 &&
    visibleEpisodes.length > 0;

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <RootBackground config={ambientConfig} />
      {showList ? (
        <View style={styles.flex}>{body()}</View>
      ) : (
        <>
          <PodcastHeaderRow variant="plain" />
          <View style={styles.flex}>{body()}</View>
        </>
      )}
      <VideoActionSheet
        visible={panelEntity !== null}
        title={panelTitle}
        actions={actions}
        onSelect={(actionId) => {
          if (panelEntity) void dispatch(actionId, panelEntity);
          setPanelEntity(null);
        }}
        onClose={() => setPanelEntity(null)}
        returnFocusRef={panelEntity ? getRef(panelEntity.video.videoId) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 4 },
  // sticky 行位于列表内容容器内，水平 20dp 内边距由 listContent 提供，不再叠加。
  stickyHeader: { paddingBottom: 4 },
  title: { fontSize: 34, fontWeight: FONT_WEIGHT.heavy, letterSpacing: -0.8 },
  subtitle: { ...TYPE_SCALE.rowDescription, marginTop: 2 },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  skeletonContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
    gap: 16,
  },
  deckSkeleton: { gap: 12 },
  deckRow: { flexDirection: 'row', gap: 12 },
  // 横滚行水平基线与 SectionTitle 标题文本对齐（listContent 提供 20dp 容器内边距，
  // 行内仅保留与 SectionTitle row 相同的 4dp 对称内边距，不再叠加第二层 20dp）。
  chips: { gap: 8, paddingVertical: 8, paddingLeft: 4, paddingRight: 4 },
  continueRow: { gap: 12, paddingBottom: 4, paddingLeft: 4, paddingRight: 4 },
  continueCard: {
    width: 220,
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 10,
    gap: 6,
  },
  continueTitle: { fontSize: 13.5, fontWeight: FONT_WEIGHT.bold, lineHeight: 18 },
  continueMeta: { fontSize: FONT_SIZE.small, fontVariant: ['tabular-nums'] },
  count: { fontSize: FONT_SIZE.small, fontVariant: ['tabular-nums'] },
  footer: { ...TYPE_SCALE.fieldHelper, textAlign: 'center', paddingVertical: 18 },
});
