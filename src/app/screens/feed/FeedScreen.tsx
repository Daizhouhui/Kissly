import { memo, useCallback, useMemo, useRef, useState, type ElementRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ok } from '@/src/core/foundation';
import { RADIUS, TYPE_SCALE, space } from '@/src/core/foundation/tokens';
import { buildFeedRows, type FeedFilter, type FeedRow, type VideoItem } from '@/src/core/library';
import type { HistoryItem } from '@/src/core/learning';
import type { DiscoverLayout, Settings } from '@/src/core/settings';
import { useI18n } from '@/src/app/i18n/useI18n';
import {
  useSetting,
  learning,
  feed,
  subscriptions,
  settingsStore,
} from '@/src/app/runtime/services';
import { useVideoActions } from '@/src/app/screens/shared/useVideoActions';
import type { VideoPanelEntity } from '@/src/app/screens/shared/videoActions';
import { useTriggerRefs, type TriggerRef } from '@/src/app/a11y/triggerRefs';
import { VideoActionSheet } from '@/src/app/screens/shared/VideoActionSheet';
import { selectionHaptic } from '@/src/app/platform/haptics';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import {
  displayTitle,
  useTranslatedTitles,
  type TranslatedTitles,
} from '@/src/app/hooks/useTranslatedTitles';
import { useScrollToTopEvent } from '@/src/app/nav/tabScrollToTop';
import {
  addSubscriptionHref,
  asHref,
  channelHref,
  favoritesHref,
  playerHref,
  ROUTES,
} from '@/src/app/nav/routes';
import { presentError } from '@/src/app/errors/presentError';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  EmptyState,
  ErrorState,
  InlineError,
  LoadingState,
  Skeleton,
  SkeletonList,
} from '@/src/ui/components/index';
import { VideoCard } from '@/src/app/screens/shared/VideoCard';
import type { AmbientSource } from '@/src/ui/theme/useAmbientGradient';
import {
  DEFAULT_AMBIENT_FADE_DISTANCE,
  RootBackground,
  type AmbientConfig,
} from '@/src/ui/root-background';
import { FeedChannelChips } from './FeedChannelChips';
import { FeedListHeader } from './FeedListHeader';
import { FeedTopBar, feedTopBarExpandedHeight } from './FeedTopBar';
import { FeedLayoutMenu, type FeedLayoutMenuAnchor } from './FeedLayoutMenu';

/** 上滑多少 dp 后头部由展开态收成紧凑条（插值区间上限）。 */
const COLLAPSE_DISTANCE = 120;

type FeedRowViewProps = {
  row: FeedRow;
  layout: Settings['discoverLayout'];
  translated: TranslatedTitles;
  historyById: Map<string, HistoryItem>;
  showChannelNickname: boolean;
  onOpenVideo: (video: VideoItem) => void;
  onLongPressVideo: (video: VideoItem) => void;
  triggerRefFor?: (videoId: string) => TriggerRef;
};

type SectionRow = { kind: 'chips' } | { kind: 'listHeader' } | { kind: 'feed'; row: FeedRow };

const FeedRowView = memo(function FeedRowView({
  row,
  layout,
  translated,
  historyById,
  showChannelNickname,
  onOpenVideo,
  onLongPressVideo,
  triggerRefFor,
}: FeedRowViewProps) {
  if (layout === 'grid') {
    return (
      <View style={styles.gridRow}>
        {row.items.map((video) => {
          const title = displayTitle(video.title, translated);
          return (
            <VideoCard
              key={video.videoId}
              variant="grid"
              video={{
                videoId: video.videoId,
                title: title.primary,
                secondaryTitle: title.secondary,
                channelTitle: showChannelNickname ? video.channelTitle : undefined,
                thumbnail: video.thumbnail,
                duration: video.duration,
                progress: historyById.get(video.videoId)?.progress,
              }}
              onPress={() => onOpenVideo(video)}
              onLongPress={() => onLongPressVideo(video)}
              triggerRef={triggerRefFor?.(video.videoId)}
            />
          );
        })}
      </View>
    );
  }
  const video = row.items[0];
  if (!video) return null;
  const title = displayTitle(video.title, translated);
  return (
    <VideoCard
      variant={layout === 'large' ? 'large' : 'row'}
      video={{
        videoId: video.videoId,
        title: title.primary,
        secondaryTitle: title.secondary,
        channelTitle: video.channelTitle,
        thumbnail: video.thumbnail,
        duration: video.duration,
        progress: historyById.get(video.videoId)?.progress,
        published: video.published,
      }}
      onPress={() => onOpenVideo(video)}
      onLongPress={() => onLongPressVideo(video)}
      triggerRef={triggerRefFor?.(video.videoId)}
    />
  );
});

type FeedPanelCallbacks = {
  onFavoriteChanged: (added: boolean) => void;
  onHistoryChanged: () => void;
  onOpenChannel: (entity: VideoPanelEntity) => void;
};

/**
 * 首页视频长按动作面板。仅在有目标实体时挂载，hook 拿到非空实体；
 * 动作执行后由接入卡关闭面板（dispatch 自身不关面板）。
 */
function FeedVideoActionPanel({
  entity,
  onFavoriteChanged,
  onHistoryChanged,
  onOpenChannel,
  onRequestClose,
  returnFocusRef,
}: {
  entity: VideoPanelEntity;
  onRequestClose: () => void;
  returnFocusRef?: TriggerRef;
} & FeedPanelCallbacks) {
  const { actions, dispatch } = useVideoActions({
    entity,
    onFavoriteChanged,
    onHistoryChanged,
    onOpenChannel,
  });
  return (
    <VideoActionSheet
      visible
      title={entity.kind === 'video' ? entity.video.title : undefined}
      actions={actions}
      onSelect={(action) => {
        dispatch(action, entity);
        onRequestClose();
      }}
      onClose={onRequestClose}
      returnFocusRef={returnFocusRef}
    />
  );
}

function FeedDeckSkeleton() {
  const theme = useTheme();
  return (
    <View style={styles.deckSkeleton}>
      <View
        style={[
          styles.deckGhost,
          {
            top: space(1.5),
            left: space(1),
            right: -space(1),
            bottom: -space(1.5),
            backgroundColor: theme.colors.skeleton,
            borderColor: theme.colors.border,
          },
        ]}
      />
      <View
        style={[
          styles.deckGhost,
          {
            top: space(3),
            left: space(2),
            right: -space(2),
            bottom: -space(3),
            backgroundColor: theme.colors.skeleton,
            borderColor: theme.colors.border,
          },
        ]}
      />
      <View
        style={[
          styles.deckMain,
          { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
        ]}
      >
        <View style={styles.deckThumb}>
          <Skeleton style={StyleSheet.absoluteFill} radius={14} />
        </View>
        <View style={styles.deckBody}>
          <Skeleton width="88%" height={15} radius={7} />
          <Skeleton width="46%" height={12} radius={6} />
        </View>
      </View>
    </View>
  );
}

function FeedFilterSkeleton() {
  return (
    <View style={styles.filterSkeletonRow}>
      <Skeleton width={76} height={32} radius={16} />
      <Skeleton width={88} height={32} radius={16} />
      <Skeleton width={44} height={44} radius={22} style={styles.filterSkeletonButton} />
    </View>
  );
}

function FeedGridCell() {
  return (
    <View style={styles.gridFeedCell}>
      <View style={styles.thumb169}>
        <Skeleton style={StyleSheet.absoluteFill} radius={14} />
      </View>
      <Skeleton width="92%" height={14} radius={7} />
      <Skeleton width="60%" height={12} radius={6} />
    </View>
  );
}

function FeedGridSkeleton() {
  return (
    <View testID="feed-skeleton-grid" style={styles.gridFeed}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={styles.gridFeedRow}>
          <FeedGridCell />
          <FeedGridCell />
        </View>
      ))}
    </View>
  );
}

function FeedLargeSkeleton() {
  return (
    <View testID="feed-skeleton-large" style={styles.largeFeed}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={styles.largeCard}>
          <View style={styles.thumb169}>
            <Skeleton style={StyleSheet.absoluteFill} radius={16} />
          </View>
          <Skeleton width="92%" height={15} radius={7} />
          <Skeleton width="55%" height={12} radius={6} />
        </View>
      ))}
    </View>
  );
}

function HomeFeedSkeleton({ layout }: { layout: Settings['discoverLayout'] }) {
  return (
    <View style={styles.homeFeedSkeleton}>
      <FeedDeckSkeleton />
      <FeedFilterSkeleton />
      {layout === 'grid' ? (
        <FeedGridSkeleton />
      ) : layout === 'large' ? (
        <FeedLargeSkeleton />
      ) : (
        <SkeletonList testID="feed-skeleton-list" variant="videoRow" count={6} />
      )}
    </View>
  );
}

export default function FeedScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const layout = useSetting('discoverLayout');
  const showChannelNickname = useSetting('showChannelNickname');
  const listRef = useRef<FlatList<SectionRow>>(null);
  const scrollY = useRef(new Animated.Value(0)).current;
  const collapse = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [0, COLLAPSE_DISTANCE],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [scrollY],
  );
  const [collapsed, setCollapsed] = useState(false);
  const onListScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
        listener: (event: { nativeEvent: { contentOffset: { y: number } } }) => {
          const next = event.nativeEvent.contentOffset.y > COLLAPSE_DISTANCE;
          setCollapsed((prev) => (prev === next ? prev : next));
        },
      }),
    [scrollY],
  );
  const [filterChannel, setFilterChannel] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  const [panelEntity, setPanelEntity] = useState<VideoPanelEntity | null>(null);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [layoutAnchor, setLayoutAnchor] = useState<FeedLayoutMenuAnchor | null>(null);
  const layoutButtonRef = useRef<ElementRef<typeof View> | null>(null);
  const { getRef } = useTriggerRefs();
  // Mutex between pull-to-refresh and load-more: the two must not run concurrently
  // and neither may re-enter while an in-flight request is already pending.
  const busyRef = useRef({ refresh: false, more: false });

  const subs = useAsyncResource(() => subscriptions.list(), []);
  const history = useAsyncResource(() => learning.history.list(), []);
  const favorites = useAsyncResource(() => learning.favorites.list(), []);

  const channelIds =
    subs.state.status === 'data' ? subs.state.value.map((item) => item.channelId) : [];
  const channelKey = channelIds.join(',');
  const home = useAsyncResource(async () => {
    if (!channelKey) {
      return ok({
        items: [] as VideoItem[],
        pool: [] as VideoItem[],
        visibleCount: 0,
        hasMore: false,
        footer: 'end' as const,
        fromCache: false,
        updatedAt: 0,
      });
    }
    return feed.loadHomeFeed({ channelIds: channelKey.split(',') });
  }, [channelKey]);

  const scrollToTop = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);
  useScrollToTopEvent('index', scrollToTop);

  const subsItems = useMemo(
    () => (subs.state.status === 'data' ? subs.state.value : []),
    [subs.state],
  );
  const historyItems = useMemo(
    () => (history.state.status === 'data' ? history.state.value : []),
    [history.state],
  );
  const favoriteIds = useMemo(
    () =>
      new Set(
        favorites.state.status === 'data' ? favorites.state.value.map((item) => item.videoId) : [],
      ),
    [favorites.state],
  );
  const watching = useMemo(
    () => feed.watchingItems(historyItems, subsItems),
    [historyItems, subsItems],
  );
  const historyById = useMemo(
    () => new Map(historyItems.map((item) => [item.videoId, item])),
    [historyItems],
  );
  // 继续观看叠放卡：按最后观看时间倒序，最多保留最近 5 张。
  const watchingDeck = useMemo(
    () =>
      [...watching]
        .sort(
          (a, b) =>
            (historyById.get(b.videoId)?.lastWatchedAt ?? 0) -
            (historyById.get(a.videoId)?.lastWatchedAt ?? 0),
        )
        .slice(0, 5),
    [watching, historyById],
  );

  const homeData = home.state.status === 'data' ? home.state.value : null;
  const visibleItems = useMemo(() => {
    const items = homeData?.items ?? [];
    const channelFiltered = filterChannel
      ? items.filter((item) => item.channelId === filterChannel)
      : items;
    if (feedFilter === 'watching') {
      return filterChannel ? watching.filter((item) => item.channelId === filterChannel) : watching;
    }
    return channelFiltered;
  }, [homeData, filterChannel, feedFilter, watching]);
  const rows = useMemo(() => buildFeedRows(visibleItems, layout), [visibleItems, layout]);
  const translated = useTranslatedTitles(visibleItems.map((item) => item.title));

  // §7 dynamic ambient: active channel avatar when filtered, else the first visible cover.
  const ambientSource = useMemo<AmbientSource>(() => {
    const activeSub = filterChannel
      ? subsItems.find((item) => item.channelId === filterChannel)
      : undefined;
    if (activeSub?.avatar) {
      return {
        kind: 'cover',
        coverUri: activeSub.avatar,
        cacheKey: `channel:${activeSub.channelId}`,
      };
    }
    const first = visibleItems[0];
    if (first?.thumbnail) {
      return { kind: 'cover', coverUri: first.thumbnail, cacheKey: `video:${first.videoId}` };
    }
    return { kind: 'static' };
  }, [filterChannel, subsItems, visibleItems]);
  const ambientConfig = useMemo<AmbientConfig>(
    () => ({
      source: ambientSource,
      strength: 'soft',
      scrollY,
      fadeDistance: DEFAULT_AMBIENT_FADE_DISTANCE,
    }),
    [ambientSource, scrollY],
  );

  const toggleLayoutMenu = useCallback(() => {
    if (layoutMenuOpen) {
      setLayoutMenuOpen(false);
      return;
    }
    layoutButtonRef.current?.measureInWindow((x, y, width, height) => {
      setLayoutAnchor({ x, y, width, height });
    });
    setLayoutMenuOpen(true);
  }, [layoutMenuOpen]);

  const selectLayout = useCallback(
    (next: DiscoverLayout) => {
      if (next !== layout) {
        selectionHaptic();
        void settingsStore.patch({ discoverLayout: next }).then((result) => {
          if (!result.ok) {
            toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
          }
        });
      }
      setLayoutMenuOpen(false);
    },
    [layout, t],
  );

  const onRefresh = async () => {
    if (!channelIds.length || busyRef.current.refresh || busyRef.current.more) return;
    busyRef.current.refresh = true;
    setRefreshing(true);
    setMoreError(null);
    const previous = homeData?.pool.length ?? 0;
    const result = await feed.loadHomeFeed({ channelIds, force: true });
    busyRef.current.refresh = false;
    setRefreshing(false);
    if (result.ok) {
      home.setData(result.value);
      const added = Math.max(0, result.value.pool.length - previous);
      if (added > 0) toast.success(t('feed.refreshAdded', { count: added }));
      else toast.info(t('feed.refreshNone'));
    } else {
      toast.error(t('feed.refreshFailed', { message: presentError(result.error, t).message }));
    }
  };

  const onLoadMore = async () => {
    if (busyRef.current.refresh || busyRef.current.more || !homeData?.hasMore) return;
    busyRef.current.more = true;
    setLoadingMore(true);
    const result = await feed.loadMoreHome();
    busyRef.current.more = false;
    setLoadingMore(false);
    if (result.ok) {
      setMoreError(null);
      home.setData(result.value);
    } else {
      setMoreError(result.error);
    }
  };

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

  const handleLongPressVideo = useCallback(
    (video: VideoItem) => {
      setPanelEntity({ kind: 'video', video, isFavorite: favoriteIds.has(video.videoId) });
    },
    [favoriteIds],
  );

  const handleFavoriteChanged = useCallback(
    (added: boolean) => {
      const current = favorites.state.status === 'data' ? favorites.state.value : [];
      const target = panelEntity?.kind === 'video' ? panelEntity.video : null;
      if (!target) return;
      const next = added
        ? [
            ...current.filter((item) => item.videoId !== target.videoId),
            {
              videoId: target.videoId,
              title: target.title,
              author: target.channelTitle,
              thumbnail: target.thumbnail,
              savedAt: Date.now(),
            },
          ]
        : current.filter((item) => item.videoId !== target.videoId);
      favorites.setData(next);
    },
    [favorites, panelEntity],
  );

  const handleHistoryChanged = useCallback(() => {
    history.reload();
  }, [history]);

  const handleOpenChannel = useCallback(
    (entity: VideoPanelEntity) => {
      if (entity.kind !== 'video') return;
      const video = entity.video;
      router.push(
        asHref(
          channelHref({
            channelId: video.channelId,
            title: video.channelTitle,
            avatar: video.channelAvatar,
          }),
        ),
      );
    },
    [router],
  );

  const headerExpandedHeight = feedTopBarExpandedHeight(insets.top);

  const chipsRow = (
    <FeedChannelChips
      subscriptions={subsItems}
      selected={filterChannel}
      onSelect={setFilterChannel}
      onAdd={() => router.push(asHref(addSubscriptionHref()))}
    />
  );

  const listHeader = (
    <View style={styles.listHeaderTopGap}>
      <FeedListHeader
        watching={filterChannel ? [] : watchingDeck}
        historyById={historyById}
        feedFilter={feedFilter}
        onSelectFilter={setFeedFilter}
        layout={layout}
        layoutButtonRef={layoutButtonRef}
        onToggleLayoutMenu={toggleLayoutMenu}
        updatedAt={homeData?.updatedAt}
        onOpenVideo={openVideo}
        onLongPressVideo={handleLongPressVideo}
        triggerRefFor={getRef}
      />
    </View>
  );

  const footer = () => {
    if (loadingMore) {
      return (
        <View style={styles.footer}>
          <ActivityIndicator color={theme.colors.primary} />
          <Text style={[styles.footerText, { color: theme.colors.textSecondary }]}>
            {t('feed.loadingMore')}
          </Text>
        </View>
      );
    }
    if (!homeData || visibleItems.length === 0) return null;
    if (moreError) {
      return (
        <View style={styles.footer}>
          <InlineError error={moreError} onRetry={() => void onLoadMore()} />
        </View>
      );
    }
    if (homeData.footer === 'page-failed') {
      return (
        <Text style={[styles.footerText, { color: theme.colors.danger }]}>
          {t('feed.footerFailed')}
        </Text>
      );
    }
    if (!homeData.hasMore) {
      return (
        <Text style={[styles.footerText, { color: theme.colors.textTertiary }]}>
          {t('feed.footerEnd')}
        </Text>
      );
    }
    return (
      <Text style={[styles.footerText, { color: theme.colors.textTertiary }]}>
        {t('feed.footerLoading')}
      </Text>
    );
  };

  const sectionRows = useMemo<SectionRow[]>(
    () => [
      { kind: 'chips' },
      { kind: 'listHeader' },
      ...rows.map((row) => ({ kind: 'feed', row }) satisfies SectionRow),
    ],
    [rows],
  );

  const sectionKeyExtractor = useCallback(
    (item: SectionRow) => (item.kind === 'feed' ? item.row.key : `section-${item.kind}`),
    [],
  );

  const renderSectionRow = ({ item }: { item: SectionRow }) => {
    if (item.kind === 'chips') return chipsRow;
    if (item.kind === 'listHeader') return listHeader;
    return (
      <FeedRowView
        row={item.row}
        layout={layout}
        translated={translated}
        historyById={historyById}
        showChannelNickname={showChannelNickname}
        onOpenVideo={openVideo}
        onLongPressVideo={handleLongPressVideo}
        triggerRefFor={getRef}
      />
    );
  };

  const plainBody = (content: React.ReactNode) => (
    <View style={[styles.flex, { paddingTop: headerExpandedHeight }]}>
      <View style={styles.contentInset}>{chipsRow}</View>
      {content}
    </View>
  );

  const body = () => {
    if (subs.state.status === 'loading') return plainBody(<LoadingState />);
    if (subs.state.status === 'error')
      return plainBody(<ErrorState error={subs.state.error} onRetry={subs.reload} />);
    if (subsItems.length === 0) {
      return plainBody(
        <EmptyState
          icon="tv-outline"
          title={t('feed.emptyTitle')}
          body={t('feed.emptyBody')}
          actionLabel={t('feed.emptyAction')}
          onAction={() => router.push(asHref(addSubscriptionHref()))}
        />,
      );
    }
    if (home.state.status === 'loading') return plainBody(<HomeFeedSkeleton layout={layout} />);
    if (home.state.status === 'error') {
      return plainBody(
        <ErrorState error={home.state.error} title={t('feed.errorTitle')} onRetry={home.reload} />,
      );
    }
    if (visibleItems.length === 0) {
      const filtered = Boolean(filterChannel) || feedFilter === 'watching';
      return plainBody(
        <EmptyState
          icon="film-outline"
          title={filtered ? t('feed.noMatch') : t('feed.emptyTitle')}
          body={filtered ? undefined : t('feed.emptyBody')}
          actionLabel={filtered ? t('feed.channelFilterAll') : t('feed.emptyAction')}
          onAction={() => {
            if (filterChannel) setFilterChannel(null);
            else if (feedFilter === 'watching') setFeedFilter('all');
            else router.push(asHref(addSubscriptionHref()));
          }}
        />,
      );
    }
    return (
      <Animated.FlatList
        ref={listRef}
        data={sectionRows}
        keyExtractor={sectionKeyExtractor}
        renderItem={renderSectionRow}
        ListFooterComponent={footer}
        onScroll={onListScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.listContent,
          { paddingTop: headerExpandedHeight, paddingBottom: 110 + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
        onEndReached={() => void onLoadMore()}
        onEndReachedThreshold={0.4}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        showsVerticalScrollIndicator={false}
      />
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <RootBackground config={ambientConfig} />
      <View style={styles.flex}>{body()}</View>
      <FeedTopBar
        collapse={collapse}
        collapsed={collapsed}
        onOpenFavorites={() => router.push(asHref(favoritesHref()))}
        onOpenHistory={() => router.push(asHref(ROUTES.history))}
        onOpenSearch={() => router.push(asHref(addSubscriptionHref()))}
      />
      {layoutMenuOpen ? (
        <FeedLayoutMenu
          anchor={layoutAnchor}
          current={layout}
          onSelect={selectLayout}
          onClose={() => setLayoutMenuOpen(false)}
          returnFocusRef={layoutButtonRef}
        />
      ) : null}
      {panelEntity ? (
        <FeedVideoActionPanel
          entity={panelEntity}
          onFavoriteChanged={handleFavoriteChanged}
          onHistoryChanged={handleHistoryChanged}
          onOpenChannel={handleOpenChannel}
          onRequestClose={() => setPanelEntity(null)}
          returnFocusRef={getRef(panelEntity.video.videoId)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  contentInset: { paddingHorizontal: 20 },
  listHeaderTopGap: { marginTop: space(2) },
  listContent: {
    paddingHorizontal: 20,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  gridRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  homeFeedSkeleton: { gap: space(4), paddingTop: space(2) },
  deckSkeleton: { position: 'relative', paddingBottom: space(3) },
  deckGhost: {
    position: 'absolute',
    borderRadius: RADIUS.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  deckMain: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    padding: space(3),
    borderRadius: RADIUS.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  deckThumb: {
    width: '38%',
    aspectRatio: 16 / 9,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  deckBody: { flex: 1, gap: space(1.5), justifyContent: 'center' },
  filterSkeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  filterSkeletonButton: { marginLeft: 'auto' },
  gridFeed: { gap: space(4) },
  gridFeedRow: { flexDirection: 'row', gap: space(2.5) },
  gridFeedCell: { flex: 1, gap: space(2) },
  thumb169: {
    width: '100%',
    aspectRatio: 16 / 9,
    overflow: 'hidden',
    marginBottom: space(1),
  },
  largeFeed: { gap: space(4) },
  largeCard: { gap: space(2) },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 18,
  },
  footerText: { ...TYPE_SCALE.fieldHelper, textAlign: 'center', paddingVertical: 18 },
});
