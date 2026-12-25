import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  GestureResponderEvent,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Reanimated, {
  interpolateColor,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppStore } from '../../src/core/store';
import { DiscoverLayout, HistoryItem, Subscription, VideoItem } from '../../src/core/types';
import { relativeTime } from '../../src/core/utils';
import { feedFooterState } from '../../src/core/feedFooter';
import {
  FeedRow,
  buildFeedRows,
  buildWatchingItems,
  indexHistoryById,
  indexSubscriptionsByTitle,
  indexVideoPool,
  selectVisibleItems,
  selectWatchingEntries,
} from '../../src/core/feed/feedSelectors';
import { useFeed } from '../../src/hooks/useFeed';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { AppPressable, triggerHaptic } from '../../src/ui/app-pressable';
import { toast } from '../../src/ui/app-toast';
import { continueWatchingHref } from '../../src/ui/ContinueWatchingDeck';
import { FeedHeader } from '../../src/ui/feed/FeedHeader';
import { useAppTheme } from '../../src/ui/theme';
import { getAmbientGradient } from '../../src/themePalette';
import { usePageAmbient } from '../../src/ui/root-background';
import {
  VideoActionMenu,
  VideoMenuAnchor,
} from '../../src/ui/VideoActionMenu';
import { FeedRowView } from '../../src/ui/FeedRowView';
import { LAYOUT_SETTLE } from '../../src/ui/feed/layoutSettle';
import { VideoListSkeleton } from '../../src/ui/ContentSkeletons';
import { NetworkErrorState } from '../../src/ui/NetworkErrorState';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


type Filter = 'all' | 'watching';

// 页面结构：顶部标题行随视频流滚动向上折叠消失，搜索栏吸顶在状态栏下方，
// 视频流在搜索栏下方的独立列表里滚动。
const TOP_GAP = 8;
const TITLE_SEARCH_GAP = 12;
const SEARCH_HEIGHT = 48;
const SEARCH_BOTTOM_SPACE = 8;
const DEFAULT_TITLE_HEIGHT = 50;
const LIST_HEADER_GAP = 20;

export default function HomeScreen() {
  useI18n();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const subscriptions = useAppStore((state) => state.subscriptions);
  const history = useAppStore((state) => state.history);
  const toggleFavorite = useAppStore((state) => state.toggleFavorite);
  const recordHistory = useAppStore((state) => state.recordHistory);
  const removeHistory = useAppStore((state) => state.removeHistory);
  const layout = useAppStore((state) => state.settings.discoverLayout);
  const patchSettings = useAppStore((state) => state.patchSettings);
  /**
   * 布局切换过渡（列表 / 网格 / 大图）。
   *
   * 刻意**不用**包裹整个列表做 opacity 动画，也不给每个 cell 挂
   * layout / entering 动画：那等于让滚动容器每帧都参与一次动画计算，越用越卡。
   * 这里分成两层，成本都是常数：
   * 1. 遮罩：一帧压暗，盖住行数据整体换掉时的那次重排；
   * 2. 落位：可见行挂载后各自做一次 transform + opacity 动画（LayoutSettleView），
   *    前几行错峰，卡片像从上一版的形态收进新位置，而不是闪一下。
   * 顶部标题、搜索栏、频道条属于 ListHeader，切换时保持不动。
   */
  const switchScrim = useSharedValue(0);
  const switchScrimStyle = useAnimatedStyle(() => ({ opacity: switchScrim.value }));
  const [settleAt, setSettleAt] = useState(0);
  const applyLayout = useCallback(
    (next: DiscoverLayout) => {
      if (next === layout) return;
      switchScrim.value = withTiming(LAYOUT_SETTLE.scrim.peak, {
        duration: LAYOUT_SETTLE.scrim.fadeIn,
      });
      setTimeout(() => {
        // 时间戳先落地，行组件挂载时用它判断自己属于本次切换。
        setSettleAt(Date.now());
        patchSettings({ discoverLayout: next });
        switchScrim.value = withTiming(0, { duration: LAYOUT_SETTLE.scrim.fadeOut });
      }, LAYOUT_SETTLE.scrim.fadeIn);
    },
    [layout, patchSettings, switchScrim]
  );
  const bgStyle = useAppStore((state) => state.settings.bgStyle);
  const showChannelNickname = useAppStore(
    (state) => state.settings.showChannelNickname === true
  );
  const [filter, setFilter] = useState<Filter>('all');
  const [channelFilter, setChannelFilter] = useState('');
  const [actionTarget, setActionTarget] = useState<{
    item: VideoItem;
    anchor: VideoMenuAnchor;
    fromContinue?: boolean;
  } | null>(null);
  const [refreshToast, setRefreshToast] = useState('');
  const refreshToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<FlatList<FeedRow>>(null);
  const lastVideoTabPress = useRef(0);
  const subLongPressedRef = useRef(false);
  const subResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [titleHeight, setTitleHeight] = useState(DEFAULT_TITLE_HEIGHT);
  const scrollY = useSharedValue(0);
  const ambientFadeDistance = useSharedValue(240);
  const ambient = useMemo(
    () => getAmbientGradient(theme.mode, theme.accent, bgStyle),
    [theme.mode, theme.accent, bgStyle]
  );
  usePageAmbient(useMemo(() => ({ scrollY, fadeDistance: ambientFadeDistance }), [scrollY, ambientFadeDistance]));

  const titleTop = insets.top + TOP_GAP;
  // 标题行完全滑出需要的滚动距离：自身高度 + 与搜索栏的间距。
  const collapseDistance = titleHeight + TITLE_SEARCH_GAP;
  // 展开状态时搜索栏的落点；滚过 collapseDistance 后停在 titleTop（吸顶）。
  const searchTop = titleTop + collapseDistance;
  const fixedHeaderBottom = searchTop + SEARCH_HEIGHT + SEARCH_BOTTOM_SPACE;
  const listTopPadding = fixedHeaderBottom + LIST_HEADER_GAP;

  const handleFeedScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = Math.max(0, event.contentOffset.y);
  });

  // 首页只需要「当前操作项是否已收藏」这一个布尔：按目标 videoId 做选择器，
  // 收藏任意其它视频时不会让整页重渲。
  const actionTargetVideoId = actionTarget?.item.videoId ?? '';
  const actionTargetFavorited = useAppStore((state) =>
    actionTargetVideoId
      ? state.favorites.some((fav) => fav.videoId === actionTargetVideoId)
      : false
  );  const collapseShiftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.min(scrollY.value, collapseDistance) }],
  }));
  // 搜索栏吸顶时多上移 TOP_GAP，直接贴住状态栏下方，不留细缝。
  const searchShiftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.min(scrollY.value, collapseDistance + TOP_GAP) }],
  }));
  // 吸顶区域的遮罩底色跟随根背景氛围光一起从顶部氛围色淡到页面底色；
  // 顶部静止时透明，避免破坏首屏根背景的连续渐变。
  const headerBackdropStyle = useAnimatedStyle(() => {
    const progress = Math.min(
      1,
      Math.max(0, scrollY.value / Math.max(1, ambientFadeDistance.value))
    );
    return {
      opacity: Math.min(1, Math.max(0, scrollY.value / 24)),
      backgroundColor: interpolateColor(
        progress,
        [0, 1],
        [ambient.top, ambient.base]
      ),
    };
  }, [ambient.base, ambient.top, ambientFadeDistance, scrollY]);
  const {
    items,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    updatedAt,
    loadIssue,
    retry,
    moreIssue,
    refreshWithResult,
    loadMore,
  } = useFeed(channelFilter);

  const showRefreshToast = useCallback((message: string) => {
    if (refreshToastTimer.current) clearTimeout(refreshToastTimer.current);
    setRefreshToast(message);
    refreshToastTimer.current = setTimeout(() => {
      setRefreshToast('');
      refreshToastTimer.current = null;
    }, 2200);
  }, []);

  const openPlayer = useCallback(
    (item: VideoItem) => {
      router.push({
        pathname: '/player',
        params: {
          videoId: item.videoId,
          title: item.title,
          author: item.channelTitle,
          poster: item.thumbnail || '',
        },
      } as any);
    },
    [router]
  );

  const openChannelDetail = useCallback(
    (item: VideoItem) => {
      if (!item.channelId) return;
      router.push({
        pathname: '/channel',
        params: {
          channelId: item.channelId,
          title: item.channelTitle,
          avatar: item.channelAvatar ?? '',
        },
      } as any);
    },
    [router]
  );

  const closeActionMenu = useCallback(() => setActionTarget(null), []);

  const openSubscriptionChannel = useCallback(
    (sub: Subscription) => {
      if (!sub.channelId) return;
      router.push({
        pathname: '/channel',
        params: {
          channelId: sub.channelId,
          title: sub.title,
          avatar: sub.avatar ?? '',
        },
      } as any);
    },
    [router]
  );

  const handleSubLongPress = useCallback(
    (sub: Subscription) => {
      subLongPressedRef.current = true;
      if (subResetTimerRef.current) clearTimeout(subResetTimerRef.current);
      // Navigating away can skip the release event; always clear the guard.
      subResetTimerRef.current = setTimeout(() => {
        subLongPressedRef.current = false;
        subResetTimerRef.current = null;
      }, 500);
      triggerHaptic('tiny');
      openSubscriptionChannel(sub);
    },
    [openSubscriptionChannel]
  );

  const handleSubPress = useCallback(
    (sub: Subscription, active: boolean) => {
      if (subLongPressedRef.current) return;
      setChannelFilter(active ? '' : sub.channelId);
      // 点频道头像是在看这个频道自己的视频流，不是在看「观看中」，
      // 所以顺手回到「全部」，避免筛选被锁在观看中页签里。
      if (filter !== 'all') setFilter('all');
    },
    [filter]
  );

  const handleSubPressOut = useCallback(() => {
    if (subResetTimerRef.current) clearTimeout(subResetTimerRef.current);
    if (!subLongPressedRef.current) return;
    subResetTimerRef.current = setTimeout(() => {
      subLongPressedRef.current = false;
      subResetTimerRef.current = null;
    }, 350);
  }, []);

  const handleVideoLongPress = useCallback(
    (item: VideoItem, event: GestureResponderEvent) => {
      const { pageX, pageY } = event.nativeEvent;
      const anchor: VideoMenuAnchor = { x: pageX, y: pageY };
      setActionTarget({ item, anchor });
      triggerHaptic('tiny');
    },
    []
  );

  const openHistoryItem = useCallback(
    (entry: HistoryItem) => {
      router.push(continueWatchingHref(entry));
    },
    [router]
  );

  const handleContinueLongPress = useCallback(
    (entry: HistoryItem, event: GestureResponderEvent) => {
      const { pageX, pageY } = event.nativeEvent;
      const sub = subscriptions.find((item) => item.title === entry.author);
      const item: VideoItem = {
        videoId: entry.videoId,
        title: entry.title,
        channelId: sub?.channelId ?? '',
        channelTitle: entry.author || sub?.title || '',
        channelAvatar: sub?.avatar,
        published: entry.lastWatchedAt,
        thumbnail:
          entry.thumbnail || `https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg`,
        duration: entry.duration,
      };
      setActionTarget({
        item,
        anchor: { x: pageX, y: pageY },
        fromContinue: true,
      });
      triggerHaptic('tiny');
    },
    [subscriptions]
  );

  const handleMenuPlay = () => {
    const target = actionTarget;
    closeActionMenu();
    if (!target) return;
    if (target.fromContinue) {
      const entry = history.find((item) => item.videoId === target.item.videoId);
      if (entry) {
        openHistoryItem(entry);
        return;
      }
    }
    openPlayer(target.item);
  };

  const handleMenuMarkWatched = () => {
    const target = actionTarget;
    closeActionMenu();
    if (!target) return;
    const item = target.item;
    const existing = history.find((entry) => entry.videoId === item.videoId);
    const duration = item.duration ?? existing?.duration;
    const resumeAt = duration && duration > 0.5 ? duration : existing?.resumeAt;
    recordHistory({
      videoId: item.videoId,
      title: item.title,
      author: item.channelTitle,
      thumbnail: item.thumbnail || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
      progress: 1,
      ...(resumeAt ? { resumeAt } : {}),
      ...(duration ? { duration } : {}),
      lastWatchedAt: Date.now(),
    });
    toast.success(tr("已标为已看"));
  };

  const handleMenuChannel = () => {
    const target = actionTarget;
    closeActionMenu();
    if (!target) return;
    openChannelDetail(target.item);
  };

  const handleMenuFavorite = () => {
    const target = actionTarget;
    closeActionMenu();
    if (!target) return;
    const item = target.item;
    const added = toggleFavorite({
      videoId: item.videoId,
      title: item.title,
      author: item.channelTitle,
      thumbnail: item.thumbnail || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
      savedAt: Date.now(),
    });
    if (added) toast.success(tr("已收藏视频"));
    else toast.info(tr("已取消视频收藏"));
  };

  const handleMenuRemoveFromContinue = () => {
    const target = actionTarget;
    closeActionMenu();
    if (!target) return;
    removeHistory([target.item.videoId]);
    toast.info(tr("已从继续观看中移除"));
  };

  useEffect(() => {
    // Double-tapping the active video tab returns the feed to the top.
    const unsubscribeTab = (navigation as any).addListener('tabPress', () => {
      if (!navigation.isFocused()) return;
      const now = Date.now();
      if (now - lastVideoTabPress.current < 350) {
        lastVideoTabPress.current = 0;
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
        return;
      }
      lastVideoTabPress.current = now;
    });
    const unsubscribeBlur = navigation.addListener('blur', () => {
      lastVideoTabPress.current = 0;
    });
    return () => {
      unsubscribeTab();
      unsubscribeBlur();
    };
  }, [navigation]);

  useEffect(() => {
    return () => {
      if (refreshToastTimer.current) clearTimeout(refreshToastTimer.current);
    };
  }, []);

  const handleRefresh = useCallback(async () => {
    const result = await refreshWithResult();
    if (result.added > 0) {
      showRefreshToast(
        result.added === 1
          ? tr("发现 1 个新视频")
          : tr("发现 {count} 个新视频", { count: result.added })
      );
    } else {
      showRefreshToast(tr("未发现新视频"));
    }
  }, [refreshWithResult, showRefreshToast]);

  const historyById = useMemo(() => indexHistoryById(history), [history]);

  const watching = useMemo(() => selectWatchingEntries(history), [history]);

  const poolById = useMemo(() => indexVideoPool(items), [items]);

  const subByTitle = useMemo(
    () => indexSubscriptionsByTitle(subscriptions),
    [subscriptions]
  );

  // 「观看中」按历史记录出列表，不再限定在订阅频道的视频池里；订阅过的频道
  // 仍用视频池里的完整信息（时长、发布时间、头像）补齐显示。
  const watchingItems = useMemo<VideoItem[]>(
    () => buildWatchingItems(watching, poolById, subByTitle),
    [watching, poolById, subByTitle]
  );

  const visible = useMemo(
    () => selectVisibleItems(filter, items, watchingItems),
    [filter, items, watchingItems]
  );

  const openFeedItem = useCallback(
    (item: VideoItem) => {
      const entry = historyById.get(item.videoId);
      if (entry) {
        openHistoryItem(entry);
        return;
      }
      openPlayer(item);
    },
    [historyById, openHistoryItem, openPlayer]
  );

  // Keep a single-column FlatList for every layout so switching grid/list/large
  // never remounts the list (and its heavy header / channel strip).
  const feedRows = useMemo<FeedRow[]>(
    () => buildFeedRows(visible, layout),
    [layout, visible]
  );

  /**
   * 点击一行。`filter` 只在两个页签之间切换，这次变化不影响滚动中的列表，
   * 所以回调本身对行组件是稳定的，行不会因为父级重渲染而重算。
   */
  const handleOpenRowItem = useCallback(
    (item: VideoItem) => {
      if (filter === 'watching') {
        openFeedItem(item);
        return;
      }
      openPlayer(item);
    },
    [filter, openFeedItem, openPlayer]
  );

  const handleRowLongPress = useCallback(
    (item: VideoItem, event: GestureResponderEvent) => {
      handleVideoLongPress(item, event);
    },
    [handleVideoLongPress]
  );

  const openSearch = () => router.push('/add-subscription' as any);

  const titleHeader = (
    <View
      style={[styles.titleRow, { paddingHorizontal: 20 }]}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.height);
        if (next > 0 && next !== titleHeight) setTitleHeight(next);
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.colors.text, fontSize: 34, fontWeight: '300', letterSpacing: -1.1 }}>
          YouTube
        </Text>
      </View>
      <AppPressable
        onPress={() => router.push('/subscriptions' as any)}
        hitSlop={8}
        feedback="ripple"
        radius={RADIUS.pill}
        accessibilityLabel={tr("管理全部频道")}
        style={[
          styles.allChannelsButton,
          {
            backgroundColor: theme.colors.surfaceAlt,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <Ionicons name="albums-outline" size={24} color={theme.colors.textSecondary} />
      </AppPressable>
    </View>
  );

  const searchHeader = (
    <AppPressable
      onPress={openSearch}
      feedback="ripple"
      radius={RADIUS.pill}
      accessibilityLabel={tr("搜索 YouTube")}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 18,
        backgroundColor: theme.colors.surfaceAlt,
        borderRadius: RADIUS.pill,
        ...CONTINUOUS_CORNER,
        paddingHorizontal: 13,
        height: SEARCH_HEIGHT,
      }}
    >
      <Ionicons name="search" size={21} color={theme.colors.textSecondary} />
      <Text style={{ flex: 1, color: theme.colors.textSecondary, fontSize: 16 }}>
        {tr("搜索 YouTube")}</Text>
    </AppPressable>
  );

  /**
   * 头部动作保持稳定引用：头部是 memo 组件，回调每次重建就会让它白 memo。
   */
  const handleSelectFilter = useCallback((next: Filter) => {
    setFilter(next);
    // 「观看中」永远是全站口径，进入时清掉频道筛选。
    if (next === 'watching') setChannelFilter('');
  }, []);

  const handleDeckMeasured = useCallback(
    (y: number, height: number) => {
      const deckBottom = listTopPadding + y + height;
      const target = height > 0 ? deckBottom - (fixedHeaderBottom + 16) : 240;
      ambientFadeDistance.value = Math.min(680, Math.max(140, target));
    },
    [ambientFadeDistance, fixedHeaderBottom, listTopPadding]
  );

  const listHeader = (
    <FeedHeader
      subscriptions={subscriptions}
      watching={watching}
      channelFilter={channelFilter}
      showChannelNickname={showChannelNickname}
      filter={filter}
      onSubPress={handleSubPress}
      onSubLongPress={handleSubLongPress}
      onSubPressOut={handleSubPressOut}
      onOpenHistory={openHistoryItem}
      onContinueLongPress={handleContinueLongPress}
      onSelectFilter={handleSelectFilter}
      onSelectLayout={applyLayout}
      onDeckMeasured={handleDeckMeasured}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <Reanimated.FlatList
        ref={listRef}
        data={feedRows}
        keyExtractor={(row) => row.key}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={7}
        // 视频流是独立滚动区：内容从展开态顶部区域（标题 + 搜索栏）下方开始，
        // 向上滑时穿过吸顶搜索栏下方。
        contentContainerStyle={{
          paddingTop: listTopPadding,
          paddingHorizontal: 20,
          paddingBottom: 96,
          flexGrow: 1,
        }}
        ListHeaderComponent={listHeader}
        onScroll={handleFeedScroll}
        scrollEventThrottle={16}
        renderItem={({ item: row, index }: { item: FeedRow; index: number }) => (
          <FeedRowView
            // 行 key 里带上布局：列表和大图的视频顺序相同，只按 videoId 做 key
            // 时这两种布局之间切换不会重建行，落位动画就没有机会播。
            key={`${layout}:${row.key}`}
            row={row}
            layout={layout}
            rowIndex={index}
            settleAt={settleAt}
            onOpen={handleOpenRowItem}
            onLongPress={handleRowLongPress}
          />
        )}
        onEndReached={() => {
          // 「观看中」来自历史记录，没有可继续加载的下一页。
          if (filter === 'watching') return;
          loadMore();
        }}
        onEndReachedThreshold={0.45}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            progressViewOffset={fixedHeaderBottom}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
        ListEmptyComponent={
          loading ? (
            <View style={{ paddingTop: 2 }}>
              <VideoListSkeleton
                variant={layout === 'grid' ? 'grid' : layout === 'large' ? 'large' : 'list'}
              />
            </View>
          ) : subscriptions.length === 0 ? (
            <View style={{ alignItems: 'center', paddingTop: 52, paddingHorizontal: 26 }}>
              <View
                style={{
                  width: 76,
                  height: 76,
                  borderRadius: RADIUS.pill,
                  backgroundColor: theme.colors.primarySoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 16,
                }}
              >
                <Ionicons name="logo-youtube" size={32} color={theme.colors.primary} />
              </View>
              <Text style={{ color: theme.colors.text, fontSize: 18, fontWeight: '800', marginBottom: 7 }}>
                {tr("从第一个频道开始")}</Text>
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 13,
                  lineHeight: 20,
                  textAlign: 'center',
                  marginBottom: 20,
                }}
              >
                {tr("搜索常看的 YouTube 频道，首页会按更新时间汇总。")}</Text>
              <AppPressable
                onPress={openSearch}
                feedback="ripple"
                tone="onColor"
                radius={RADIUS.control}
                accessibilityRole="button"
                style={{
                  height: 44,
                  paddingHorizontal: 26,
                  borderRadius: RADIUS.control,
                  ...CONTINUOUS_CORNER,
                  backgroundColor: theme.colors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: theme.colors.onPrimary, fontSize: 13.5, fontWeight: '800' }}>{tr("搜索频道")}</Text>
              </AppPressable>
            </View>
          ) : loadIssue ? (
            <NetworkErrorState kind={loadIssue} onRetry={retry} />
          ) : (
            <View style={{ alignItems: 'center', paddingTop: 46 }}>
              <Ionicons name="search-outline" size={32} color={theme.colors.textTertiary} />
              <Text style={{ color: theme.colors.textSecondary, fontSize: 13, marginTop: 12 }}>
                {filter === 'watching'
                  ? tr("还没有看到一半的视频")
                  : tr("没有找到匹配的视频")}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          visible.length > 0 ? (
            <View style={{ paddingTop: 14, paddingBottom: 8, alignItems: 'center', gap: 6 }}>
              {loadingMore ? <ActivityIndicator size="small" color={theme.colors.primary} /> : null}
              <Text style={{ color: theme.colors.textTertiary, fontSize: 11 }}>
                {(() => {
                  const state = feedFooterState({
                    watching: filter === 'watching',
                    moreIssue,
                    hasMore,
                  });
                  if (state === 'page-failed') return tr("这一页没加载出来，继续上滑会重试");
                  if (state === 'loading-more') return tr("上滑自动加载更多");
                  return tr("已经到底了");
                })()}
                {updatedAt && filter === 'all' && !moreIssue
                  ? tr(" · {time}更新", { time: relativeTime(updatedAt) })
                  : ''}
              </Text>
            </View>
          ) : (
            <View />
          )
        }
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      />

      {/*
        布局切换用的纯色遮罩：单层 View，只在切换的那一帧压暗，
        盖住行数据整体换掉时的重排；随后卡片各自落位（LayoutSettleView）。
        盖在列表之上、顶部标题/搜索栏之下，所以切换时只有内容区变暗。
      */}
      <Reanimated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: theme.colors.bg },
          switchScrimStyle,
        ]}
      />

      {/* 顶部可折叠标题 + 吸顶搜索栏：覆盖在视频流上方，随列表滚动平移。 */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: fixedHeaderBottom,
          zIndex: 20,
        }}
      >
        {/* 状态栏区域的不透明底：挡住向上滚入屏幕顶部的视频流内容。 */}
        <Reanimated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: titleTop,
              zIndex: 3,
            },
            headerBackdropStyle,
          ]}
        />
        <Reanimated.View
          style={{
            position: 'absolute',
            top: titleTop,
            left: 0,
            right: 0,
            height: titleHeight,
            overflow: 'visible',
          }}
        >
          <Reanimated.View style={collapseShiftStyle}>{titleHeader}</Reanimated.View>
        </Reanimated.View>
        <Reanimated.View
          style={[
            {
              position: 'absolute',
              // 背景向上多盖住标题与搜索栏之间的间距（再多 4dp 防取整），
              // 折叠过程中标题下缘与搜索栏之间不会漏出滚动内容。
              top: searchTop - (TITLE_SEARCH_GAP + 4),
              left: 0,
              right: 0,
              paddingTop: TITLE_SEARCH_GAP + 4,
              paddingHorizontal: 20,
              paddingBottom: SEARCH_BOTTOM_SPACE,
              zIndex: 4,
            },
            searchShiftStyle,
          ]}
        >
          <Reanimated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, headerBackdropStyle]}
          />
          {searchHeader}
        </Reanimated.View>
      </View>

      {refreshToast ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 24,
            right: 24,
            bottom: Math.max(insets.bottom, 0) + 92,
            alignItems: 'center',
            zIndex: 30,
          }}
        >
          <View
            style={{
              maxWidth: '92%',
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: RADIUS.pill,
              backgroundColor: 'rgba(20,17,25,0.92)',
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: 'rgba(255,255,255,0.14)',
            }}
          >
            <Text style={{ color: theme.colors.onPrimary, fontSize: 12.5, fontWeight: '700' }}>
              {refreshToast}
            </Text>
          </View>
        </View>
      ) : null}

      <VideoActionMenu
        anchor={actionTarget?.anchor ?? null}
        favorited={actionTargetFavorited}
        onClose={closeActionMenu}
        onPlay={handleMenuPlay}
        onMarkWatched={handleMenuMarkWatched}
        onChannel={handleMenuChannel}
        onFavorite={handleMenuFavorite}
        showRemoveFromContinue={actionTarget?.fromContinue === true}
        onRemoveFromContinue={handleMenuRemoveFromContinue}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 4,
    gap: 9,
  },
  allChannelsButton: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.pill,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },


});
