import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Link, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  GestureResponderEvent,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Reanimated, {
  FadeInDown,
  LinearTransition,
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
  inContinueWatching,
} from '../../src/core/watchProgress';
import { useFeed } from '../../src/hooks/useFeed';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { AppPressable, triggerHaptic } from '../../src/ui/app-pressable';
import { toast } from '../../src/ui/app-toast';
import {
  ContinueWatchingDeck,
  continueWatchingHref,
} from '../../src/ui/ContinueWatchingDeck';
import { useAppTheme } from '../../src/ui/theme';
import { getAmbientGradient } from '../../src/themePalette';
import { usePageAmbient } from '../../src/ui/root-background';
import { usePopoverTransition } from '../../src/ui/use-popover-transition';
import {
  VideoActionMenu,
  VideoMenuAnchor,
} from '../../src/ui/VideoActionMenu';
import { VideoCard } from '../../src/ui/VideoCard';
import { VideoListSkeleton } from '../../src/ui/ContentSkeletons';
import { NetworkErrorState } from '../../src/ui/NetworkErrorState';
import { upgradeYoutubeAvatarUrl } from '../../src/ui/youtube-avatar-url';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


type Filter = 'all' | 'watching';

type FeedRow = { key: string; items: VideoItem[] };

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'watching', label: '观看中' },
];

// 订阅头像行：Trancy 风格——默认无描边，选中后才显示细主题色圆环。
const SUB_AVATAR_SIZE = 68;
const SUB_AVATAR_RING_WIDTH = 2;
const SUB_AVATAR_GAP = 12;
const SUB_NICKNAME_SPACE = 18;

const LAYOUTS: Array<{ id: DiscoverLayout; label: string }> = [
  { id: 'list', label: '列表' },
  { id: 'grid', label: '网格' },
  { id: 'large', label: '大图' },
];

// 页面结构：顶部标题行随视频流滚动向上折叠消失，搜索栏吸顶在状态栏下方，
// 视频流在搜索栏下方的独立列表里滚动。
const TOP_GAP = 8;
const TITLE_SEARCH_GAP = 12;
const SEARCH_HEIGHT = 48;
const SEARCH_BOTTOM_SPACE = 8;
const DEFAULT_TITLE_HEIGHT = 50;
const LIST_HEADER_GAP = 20;

function LayoutGlyph({
  id,
  size = 20,
  color,
}: {
  id: DiscoverLayout;
  size?: number;
  color: string;
}) {
  if (id === 'grid') {
    return <Ionicons name="grid-outline" size={size} color={color} />;
  }
  if (id === 'list') {
    return <Ionicons name="list-outline" size={size + 2} color={color} />;
  }
  const boxWidth = size * 0.78;
  const boxHeight = size * 0.34;
  const stroke = 1.35;
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          position: 'absolute',
          left: (size - boxWidth) / 2,
          top: size * 0.08,
          width: boxWidth,
          height: boxHeight,
          borderRadius: 2.5,
          borderWidth: stroke,
          borderColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: (size - boxWidth) / 2,
          top: size * 0.58,
          width: boxWidth,
          height: boxHeight,
          borderRadius: 2.5,
          borderWidth: stroke,
          borderColor: color,
        }}
      />
    </View>
  );
}

function LayoutSwitcher({ onSelect }: { onSelect?: (id: DiscoverLayout) => void }) {
  const theme = useAppTheme();
  const layout = useAppStore((state) => state.settings.discoverLayout);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const [menuOpen, setMenuOpen] = useState(false);
  const [anchor, setAnchor] = useState({ top: 0, right: 16 });
  const transition = usePopoverTransition(menuOpen, 'below');
  const buttonRef = useRef<any>(null);

  const openMenu = () => {
    const button = buttonRef.current;
    if (!button?.measureInWindow) {
      setMenuOpen(true);
      return;
    }
    button.measureInWindow((x: number, y: number, width: number, height: number) => {
      const screenWidth = Dimensions.get('window').width;
      setAnchor({
        top: y + height + 8,
        right: Math.max(12, screenWidth - x - width),
      });
      setMenuOpen(true);
    });
  };

  return (
    <>
      <View ref={buttonRef} collapsable={false}>
        <AppPressable
          onPress={openMenu}
          hitSlop={6}
          feedback="ripple"
          radius={RADIUS.pill}
          accessibilityLabel={tr("切换视频布局")}
          style={{
            width: 36,
            height: 36,
            borderRadius: RADIUS.pill,
            ...CONTINUOUS_CORNER,
            backgroundColor: theme.colors.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <LayoutGlyph id={layout} size={18} color={theme.colors.textSecondary} />
        </AppPressable>
      </View>
      <Modal
        visible={transition.mounted}
        transparent
        animationType="none"
        hardwareAccelerated
        statusBarTranslucent
        onRequestClose={() => setMenuOpen(false)}
      >
        <View style={{ flex: 1 }}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
          <Animated.View
            style={[
              styles.layoutPopover,
              {
                top: anchor.top,
                right: anchor.right,
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              },
              transition.animatedStyle,
            ]}
          >
            {LAYOUTS.map((option) => {
              const active = layout === option.id;
              return (
                <AppPressable
                  key={option.id}
                  onPress={() => {
                    setMenuOpen(false);
                    if (active) return;
                    if (onSelect) onSelect(option.id);
                    else patchSettings({ discoverLayout: option.id });
                  }}
                  feedback="ripple"
                  radius={RADIUS.control}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={{
                    height: 42,
                    borderRadius: RADIUS.control,
                    ...CONTINUOUS_CORNER,
                    paddingHorizontal: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    backgroundColor: active ? theme.colors.primarySoft : 'transparent',
                  }}
                >
                  <LayoutGlyph
                    id={option.id}
                    size={18}
                    color={active ? theme.colors.primary : theme.colors.textSecondary}
                  />
                  <Text
                    style={{
                      flex: 1,
                      color: active ? theme.colors.primary : theme.colors.text,
                      fontSize: 13.5,
                      fontWeight: active ? '800' : '600',
                    }}
                  >
                    {tr(option.label)}
                  </Text>
                  {active ? (
                    <Ionicons name="checkmark" size={18} color={theme.colors.primary} />
                  ) : null}
                </AppPressable>
              );
            })}
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

export default function HomeScreen() {
  useI18n();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const subscriptions = useAppStore((state) => state.subscriptions);
  const history = useAppStore((state) => state.history);
  const favorites = useAppStore((state) => state.favorites);
  const toggleFavorite = useAppStore((state) => state.toggleFavorite);
  const recordHistory = useAppStore((state) => state.recordHistory);
  const removeHistory = useAppStore((state) => state.removeHistory);
  const layout = useAppStore((state) => state.settings.discoverLayout);
  const patchSettings = useAppStore((state) => state.patchSettings);
  /**
   * 布局切换过渡：先把内容压暗一点（80ms），在暗处完成重排，再在 220ms 内
   * 亮回来。重排瞬间的"跳"被压暗掩盖，配合每行 16ms 的错峰入场，
   * 读起来是"内容重新排好落位"，不是"整屏换成另一张画"。
   */
  const feedTint = useSharedValue(1);
  const feedTintStyle = useAnimatedStyle(() => ({ opacity: feedTint.value }));
  const applyLayout = (next: DiscoverLayout) => {
    if (next === layout) return;
    feedTint.value = withTiming(0.45, { duration: 80 });
    setTimeout(() => {
      patchSettings({ discoverLayout: next });
      feedTint.value = withTiming(1, { duration: 220 });
    }, 80);
  };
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
  const collapseShiftStyle = useAnimatedStyle(() => ({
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

  const handleSubLongPress = (sub: Subscription) => {
    subLongPressedRef.current = true;
    if (subResetTimerRef.current) clearTimeout(subResetTimerRef.current);
    // Navigating away can skip the release event; always clear the guard.
    subResetTimerRef.current = setTimeout(() => {
      subLongPressedRef.current = false;
      subResetTimerRef.current = null;
    }, 500);
    triggerHaptic('tiny');
    openSubscriptionChannel(sub);
  };

  const handleSubPress = (sub: Subscription, active: boolean) => {
    if (subLongPressedRef.current) return;
    setChannelFilter(active ? '' : sub.channelId);
    // 点频道头像是在看这个频道自己的视频流，不是在看「观看中」，
    // 所以顺手回到「全部」，避免筛选被锁在观看中页签里。
    if (filter !== 'all') setFilter('all');
  };

  const handleSubPressOut = () => {
    if (subResetTimerRef.current) clearTimeout(subResetTimerRef.current);
    if (!subLongPressedRef.current) return;
    subResetTimerRef.current = setTimeout(() => {
      subLongPressedRef.current = false;
      subResetTimerRef.current = null;
    }, 350);
  };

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

  const historyById = useMemo(
    () => new Map(history.map((item) => [item.videoId, item])),
    [history]
  );

  const watching = useMemo(
    () => history.filter(inContinueWatching),
    [history]
  );

  const poolById = useMemo(
    () => new Map(items.map((item) => [item.videoId, item])),
    [items]
  );

  const subByTitle = useMemo(() => {
    const map = new Map<string, Subscription>();
    for (const sub of subscriptions) map.set(sub.title, sub);
    return map;
  }, [subscriptions]);

  // 「观看中」按历史记录出列表，不再限定在订阅频道的视频池里；订阅过的频道
  // 仍用视频池里的完整信息（时长、发布时间、头像）补齐显示。
  const watchingItems = useMemo<VideoItem[]>(
    () =>
      watching.map((entry) => {
        const known = poolById.get(entry.videoId);
        const sub = subByTitle.get(entry.author);
        return {
          videoId: entry.videoId,
          title: entry.title || known?.title || entry.videoId,
          channelId: known?.channelId ?? sub?.channelId ?? '',
          channelTitle: entry.author || known?.channelTitle || sub?.title || '',
          channelAvatar: known?.channelAvatar ?? sub?.avatar,
          published: known?.published ?? entry.lastWatchedAt,
          thumbnail:
            entry.thumbnail ||
            known?.thumbnail ||
            `https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg`,
          duration: entry.duration ?? known?.duration,
        };
      }),
    [watching, poolById, subByTitle]
  );

  const visible = useMemo(() => {
    if (filter === 'watching') return watchingItems;
    return items;
  }, [filter, items, watchingItems]);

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
  const feedRows = useMemo<FeedRow[]>(() => {
    if (layout !== 'grid') {
      return visible.map((item) => ({ key: item.videoId, items: [item] }));
    }
    const rows: FeedRow[] = [];
    for (let index = 0; index < visible.length; index += 2) {
      const pair = visible.slice(index, index + 2);
      rows.push({ key: pair.map((item) => item.videoId).join('|'), items: pair });
    }
    return rows;
  }, [layout, visible]);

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

  const listHeader = (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -20 }}
        contentContainerStyle={{
          gap: SUB_AVATAR_GAP,
          paddingLeft: 20,
          paddingRight: 20,
          paddingTop: 0,
          paddingBottom: 4,
          alignItems: 'flex-start',
        }}
      >
        {subscriptions.map((sub) => {
          const active = channelFilter === sub.channelId;
          const avatarUri = upgradeYoutubeAvatarUrl(sub.avatar);
          return (
            <View
              key={sub.channelId}
              style={{
                width: SUB_AVATAR_SIZE,
                height: showChannelNickname ? SUB_AVATAR_SIZE + SUB_NICKNAME_SPACE : SUB_AVATAR_SIZE,
              }}
            >
              <AppPressable
                onPress={() => handleSubPress(sub, active)}
                onLongPress={() => handleSubLongPress(sub)}
                onPressOut={handleSubPressOut}
                delayLongPress={180}
                radius={RADIUS.pill}
                accessibilityLabel={sub.title}
                accessibilityHint={tr("长按查看频道详情")}
                style={{ width: SUB_AVATAR_SIZE, height: SUB_AVATAR_SIZE, borderRadius: RADIUS.pill }}
              >
                <View
                  style={[
                    styles.channelAvatar,
                    {
                      width: SUB_AVATAR_SIZE,
                      height: SUB_AVATAR_SIZE,
                      backgroundColor: avatarUri ? 'transparent' : theme.colors.surfaceAlt,
                    },
                  ]}
                >
                  {avatarUri ? (
                    <Image
                      source={{ uri: avatarUri }}
                      style={{
                        width: SUB_AVATAR_SIZE,
                        height: SUB_AVATAR_SIZE,
                        borderRadius: RADIUS.pill,
                      }}
                      contentFit="cover"
                      transition={140}
                    />
                  ) : (
                    <Text style={{ color: theme.colors.primary, fontSize: 20, fontWeight: '900' }}>
                      {(sub.title || '?').slice(0, 1).toUpperCase()}
                    </Text>
                  )}
                </View>
                <View
                  pointerEvents="none"
                  style={[
                    styles.avatarRing,
                    { borderColor: active ? theme.colors.primary : 'transparent' },
                  ]}
                />
              </AppPressable>
              {showChannelNickname ? (
                <Text
                  style={{
                    position: 'absolute',
                    top: SUB_AVATAR_SIZE + 5,
                    left: -4,
                    right: -4,
                    textAlign: 'center',
                    color: active ? theme.colors.primary : theme.colors.textSecondary,
                    fontSize: 9.5,
                    lineHeight: 13,
                  }}
                  numberOfLines={1}
                >
                  {sub.title}
                </Text>
              ) : null}
            </View>
          );
        })}
        <View
          style={{
            width: SUB_AVATAR_SIZE,
            height: showChannelNickname ? SUB_AVATAR_SIZE + SUB_NICKNAME_SPACE : SUB_AVATAR_SIZE,
          }}
        >
          <Link href="/add-subscription" asChild>
            <AppPressable
              radius={RADIUS.pill}
              accessibilityLabel={tr("添加频道")}
              style={{ width: SUB_AVATAR_SIZE, height: SUB_AVATAR_SIZE, borderRadius: RADIUS.pill }}
            >
              <View
                style={[
                  styles.channelAvatar,
                  {
                    width: SUB_AVATAR_SIZE,
                    height: SUB_AVATAR_SIZE,
                    borderWidth: SUB_AVATAR_RING_WIDTH,
                    borderColor: theme.colors.borderStrong,
                    borderStyle: 'solid',
                    backgroundColor: 'transparent',
                  },
                ]}
              >
                <Ionicons name="add" size={28} color={theme.colors.primary} />
              </View>
            </AppPressable>
          </Link>
          {showChannelNickname ? (
            <Text
              style={{
                position: 'absolute',
                top: SUB_AVATAR_SIZE + 5,
                left: -4,
                right: -4,
                textAlign: 'center',
                color: theme.colors.textSecondary,
                fontSize: 9.5,
                lineHeight: 13,
              }}
              numberOfLines={1}
            >
              {tr("添加")}</Text>
          ) : null}
        </View>
      </ScrollView>

      <View
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          const deckBottom = listTopPadding + y + height;
          const target =
            height > 0 ? deckBottom - (fixedHeaderBottom + 16) : 240;
          ambientFadeDistance.value = Math.min(680, Math.max(140, target));
        }}
      >
        <ContinueWatchingDeck
          items={watching}
          onOpen={openHistoryItem}
          onLongPress={handleContinueLongPress}
          marginTop={showChannelNickname ? 14 : 16}
        />
      </View>

      <View style={styles.filterRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((item) => {
            const active = filter === item.id;
            return (
              <AppPressable
                key={item.id}
                onPress={() => {
                  setFilter(item.id);
                  // 「观看中」永远是全站口径，进入时清掉频道筛选。
                  if (item.id === 'watching') setChannelFilter('');
                }}
                radius={RADIUS.pill}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  paddingHorizontal: 16,
                  height: 35,
                  borderRadius: RADIUS.pill,
                  ...CONTINUOUS_CORNER,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? theme.colors.primary : 'transparent',
                  borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                  borderColor: theme.colors.borderStrong,
                }}
              >
                <Text
                  style={{
                    color: active ? theme.colors.onPrimary : theme.colors.textSecondary,
                    fontSize: 14,
                    fontWeight: active ? '700' : '500',
                  }}
                >
                  {tr(item.label)}
                </Text>
              </AppPressable>
            );
          })}
        </ScrollView>
        <LayoutSwitcher onSelect={applyLayout} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <Reanimated.View style={[{ flex: 1 }, feedTintStyle]}>
        <Reanimated.FlatList
          ref={listRef}
        data={feedRows}
        // 列表↔大图只是一行内尺寸变化，不换 key，交给 layout 过渡做几何插值；
        // 网格会改变分组（两项一行），换 key 让可见行重新挂载，从而播放错峰入场，
        // 而不是整屏"啪"地换成另一个排列。
        keyExtractor={(row) => `${layout === 'grid' ? 'grid' : 'stack'}:${row.key}`}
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
          <Reanimated.View
            // 列表↔大图：同一行的行高在 240ms 内插值，卡片高度是连续长出来的。
            layout={layout === 'grid' ? undefined : LinearTransition.duration(240)}
            // 进入网格、或从网格切回来：可见行按位置错峰落位（每行 16ms，最多 8 档）。
            entering={FadeInDown.duration(190).delay(Math.min(index, 8) * 16)}
            style={layout === 'grid' ? { flexDirection: 'row', gap: 12 } : undefined}
          >
            {row.items.map((item) => (
              <View
                key={item.videoId}
                style={{
                  flex: layout === 'grid' ? (row.items.length > 1 ? 1 : 0) : undefined,
                  width:
                    layout === 'grid'
                      ? row.items.length > 1
                        ? undefined
                        : '48%'
                      : '100%',
                  minWidth: 0,
                  marginBottom: 2,
                }}
              >
                <VideoCard
                  item={{ ...item, channelAvatar: item.channelAvatar }}
                  variant={layout === 'grid' ? 'grid' : layout === 'large' ? 'large' : 'list'}
                  bleed={layout === 'list' ? 20 : 0}
                  onPress={() =>
                    filter === 'watching' ? openFeedItem(item) : openPlayer(item)
                  }
                  onLongPress={(event) => handleVideoLongPress(item, event)}
                />
              </View>
            ))}
          </Reanimated.View>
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
      </Reanimated.View>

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
        favorited={
          actionTarget
            ? favorites.some((fav) => fav.videoId === actionTarget.item.videoId)
            : false
        }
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
  channelAvatar: {
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADIUS.pill,
    borderWidth: SUB_AVATAR_RING_WIDTH,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
    marginBottom: 17.5,
  },
  layoutPopover: {
    position: 'absolute',
    width: 152,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    padding: 8,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
});
