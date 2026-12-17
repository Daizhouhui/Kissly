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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppStore } from '../../src/core/store';
import { DiscoverLayout, Subscription, VideoItem } from '../../src/core/types';
import { relativeTime } from '../../src/core/utils';
import {
  inContinueWatching,
  remainingSeconds,
  resumeTarget,
  watchedFraction,
} from '../../src/core/watchProgress';
import { useFeed } from '../../src/hooks/useFeed';
import { CONTINUOUS_CORNER, innerRadius, RADIUS } from '../../src/tokens';
import { AppPressable, triggerHaptic } from '../../src/ui/app-pressable';
import { toast } from '../../src/ui/app-toast';
import { useAppTheme } from '../../src/ui/theme';
import { usePopoverTransition } from '../../src/ui/use-popover-transition';
import {
  VideoActionMenu,
  VideoMenuAnchor,
} from '../../src/ui/VideoActionMenu';
import { VideoCard } from '../../src/ui/VideoCard';
import { VideoListSkeleton } from '../../src/ui/VideoListSkeleton';

type Filter = 'all' | 'watching';

type FeedRow = { key: string; items: VideoItem[] };

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'watching', label: '观看中' },
];

const LAYOUTS: Array<{ id: DiscoverLayout; label: string }> = [
  { id: 'list', label: '列表' },
  { id: 'grid', label: '网格' },
  { id: 'large', label: '大图' },
];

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
  return <Ionicons name="image-outline" size={size + 1} color={color} />;
}

export default function HomeScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const subscriptions = useAppStore((state) => state.subscriptions);
  const history = useAppStore((state) => state.history);
  const favorites = useAppStore((state) => state.favorites);
  const toggleFavorite = useAppStore((state) => state.toggleFavorite);
  const recordHistory = useAppStore((state) => state.recordHistory);
  const layout = useAppStore((state) => state.settings.discoverLayout);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const [filter, setFilter] = useState<Filter>('all');
  const [channelFilter, setChannelFilter] = useState('');
  const [layoutMenu, setLayoutMenu] = useState(false);
  const [layoutAnchor, setLayoutAnchor] = useState({ top: 0, right: 16 });
  const layoutMenuTransition = usePopoverTransition(layoutMenu, 'below');
  const [actionTarget, setActionTarget] = useState<{
    item: VideoItem;
    anchor: VideoMenuAnchor;
  } | null>(null);
  const [refreshToast, setRefreshToast] = useState('');
  const refreshToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<FlatList<FeedRow>>(null);
  const lastVideoTabPress = useRef(0);
  const layoutButtonRef = useRef<any>(null);
  const subLongPressedRef = useRef(false);
  const subResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { items, loading, refreshing, loadingMore, hasMore, total, updatedAt, refreshWithResult, loadMore } =
    useFeed(channelFilter);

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

  const handleMenuPlay = () => {
    const target = actionTarget;
    closeActionMenu();
    if (target) openPlayer(target.item);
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
    toast.success('已标为已看');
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
    if (added) toast.success('已收藏视频');
    else toast.info('已取消视频收藏');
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
        result.added === 1 ? '发现 1 个新视频' : `发现 ${result.added} 个新视频`
      );
    } else {
      showRefreshToast('未发现新视频');
    }
  }, [refreshWithResult, showRefreshToast]);

  const progressMap = useMemo(
    () => new Map(history.map((item) => [item.videoId, watchedFraction(item)])),
    [history]
  );

  const watching = useMemo(
    () => history.filter(inContinueWatching),
    [history]
  );

  const continueItem = watching[0];
  const continueResume = continueItem ? resumeTarget(continueItem) : 0;
  const continueFraction = continueItem ? watchedFraction(continueItem) : 0;
  const continueRemaining = continueItem ? remainingSeconds(continueItem) : null;

  const visible = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'watching') {
        const p = progressMap.get(item.videoId) ?? 0;
        return p > 0.02 && p < 0.92;
      }
      return true;
    });
  }, [filter, items, progressMap]);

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

  const openLayoutMenu = () => {
    const button = layoutButtonRef.current;
    if (!button) {
      setLayoutMenu(true);
      return;
    }
    button.measureInWindow((x: number, y: number, width: number, height: number) => {
      const screenWidth = Dimensions.get('window').width;
      setLayoutAnchor({
        top: y + height + 8,
        right: Math.max(12, screenWidth - x - width),
      });
      setLayoutMenu(true);
    });
  };

  const header = (
    <View>
      <View style={styles.titleRow}>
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
          accessibilityLabel="管理全部频道"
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

      <AppPressable
        onPress={openSearch}
        feedback="ripple"
        radius={RADIUS.pill}
        accessibilityLabel="搜索 YouTube"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 9,
          backgroundColor: theme.colors.surfaceAlt,
          borderRadius: RADIUS.pill,
          ...CONTINUOUS_CORNER,
          paddingHorizontal: 18,
          height: 50,
          marginTop: 16,
        }}
      >
        <Ionicons name="search" size={20} color={theme.colors.textTertiary} />
        <Text style={{ flex: 1, color: theme.colors.textTertiary, fontSize: 14.5 }}>
          搜索 YouTube
        </Text>
      </AppPressable>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 14, paddingRight: 8, paddingTop: 18, paddingBottom: 8 }}
      >
        <View style={{ alignItems: 'center', width: 58 }}>
          <AppPressable
            onPress={() => setChannelFilter('')}
            radius={RADIUS.pill}
            accessibilityLabel="全部频道"
            style={{ width: 58, height: 58, borderRadius: RADIUS.pill }}
          >
            <View
              style={[
                styles.channelAvatar,
                {
                  backgroundColor: channelFilter ? theme.colors.surfaceAlt : theme.colors.primarySoft,
                  borderColor: channelFilter ? 'transparent' : theme.colors.borderStrong,
                },
              ]}
            >
              <Ionicons
                name="apps-outline"
                size={22}
                color={channelFilter ? theme.colors.textTertiary : theme.colors.primary}
              />
            </View>
          </AppPressable>
          <Text
            style={{
              color: channelFilter ? theme.colors.textSecondary : theme.colors.primary,
              fontSize: 10,
              marginTop: 5,
            }}
            numberOfLines={1}
          >
            全部
          </Text>
        </View>
        {subscriptions.map((sub) => {
          const active = channelFilter === sub.channelId;
          return (
            <View key={sub.channelId} style={{ alignItems: 'center', width: 58 }}>
              <AppPressable
                onPress={() => handleSubPress(sub, active)}
                onLongPress={() => handleSubLongPress(sub)}
                onPressOut={handleSubPressOut}
                delayLongPress={180}
                radius={RADIUS.pill}
                accessibilityLabel={sub.title}
                accessibilityHint="长按查看频道详情"
                style={{ width: 58, height: 58, borderRadius: RADIUS.pill }}
              >
                <View
                  style={[
                    styles.channelAvatar,
                    {
                      borderColor: active ? theme.colors.primary : 'transparent',
                      backgroundColor: theme.colors.surfaceAlt,
                    },
                  ]}
                >
                  {sub.avatar ? (
                    <Image
                      source={{ uri: sub.avatar }}
                      style={{ width: 54, height: 54, borderRadius: RADIUS.pill }}
                      contentFit="cover"
                      transition={140}
                    />
                  ) : (
                    <Text style={{ color: theme.colors.primary, fontSize: 17, fontWeight: '900' }}>
                      {(sub.title || '?').slice(0, 1).toUpperCase()}
                    </Text>
                  )}
                </View>
              </AppPressable>
              <Text
                style={{
                  color: active ? theme.colors.primary : theme.colors.textSecondary,
                  fontSize: 9.5,
                  marginTop: 5,
                }}
                numberOfLines={1}
              >
                {sub.title}
              </Text>
            </View>
          );
        })}
        <View style={{ alignItems: 'center', width: 58 }}>
          <Link href="/add-subscription" asChild>
            <AppPressable
              radius={RADIUS.pill}
              accessibilityLabel="添加频道"
              style={{ width: 58, height: 58, borderRadius: RADIUS.pill }}
            >
              <View
                style={[
                  styles.channelAvatar,
                  {
                    borderColor: theme.colors.borderStrong,
                    borderStyle: 'solid',
                    backgroundColor: 'transparent',
                  },
                ]}
              >
                <Ionicons name="add" size={24} color={theme.colors.primary} />
              </View>
            </AppPressable>
          </Link>
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: 9.5,
              marginTop: 5,
            }}
            numberOfLines={1}
          >
            添加
          </Text>
        </View>
      </ScrollView>

      {continueItem ? (
        <AppPressable
          onPress={() =>
            router.push({
              pathname: '/player',
              params: {
                videoId: continueItem.videoId,
                title: continueItem.title,
                author: continueItem.author,
                ...(continueResume > 0 ? { startAt: String(continueResume) } : {}),
              },            } as any)
          }
          feedback="ripple"
          radius={RADIUS.card}
          accessibilityLabel={`继续观看 ${continueItem.title}`}
          style={[
            styles.continueCard,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Image
            source={{ uri: continueItem.thumbnail || `https://i.ytimg.com/vi/${continueItem.videoId}/hqdefault.jpg` }}
            style={styles.continueThumb as any}
            contentFit="cover"
            transition={140}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: theme.colors.text, fontSize: 13.5, fontWeight: '800', lineHeight: 18 }} numberOfLines={2}>
              {continueItem.title}
            </Text>
            <View
              style={{
                alignSelf: 'flex-start',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: theme.colors.surfaceAlt,
                borderRadius: RADIUS.pill,
                height: 27,
                paddingHorizontal: 9,
                marginTop: 8,
              }}
            >
              <Ionicons name="play" size={11} color={theme.colors.textSecondary} />
              <View style={{ width: 48, height: 3, borderRadius: RADIUS.pill, backgroundColor: theme.colors.borderStrong }}>
                <View
                  style={{
                    width: `${Math.max(6, Math.round(continueFraction * 100))}%` as any,
                    height: 3,
                    borderRadius: RADIUS.pill,
                    backgroundColor: theme.colors.primary,
                  }}
                />
              </View>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 9.5 }}>
                {continueRemaining == null
                  ? '继续观看'
                  : `剩 ${Math.max(1, Math.round(continueRemaining / 60))} 分钟`}
              </Text>
            </View>
          </View>
        </AppPressable>
      ) : null}

      <View style={styles.filterRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((item) => {
            const active = filter === item.id;
            return (
              <AppPressable
                key={item.id}
                onPress={() => setFilter(item.id)}
                radius={RADIUS.pill}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  paddingHorizontal: 18,
                  height: 36,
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
                    color: active ? '#FFFFFF' : theme.colors.textSecondary,
                    fontSize: 12.5,
                    fontWeight: active ? '800' : '600',
                  }}
                >
                  {item.label}
                </Text>
              </AppPressable>
            );
          })}
        </ScrollView>
        <View ref={layoutButtonRef} collapsable={false}>
          <AppPressable
            onPress={openLayoutMenu}
            hitSlop={6}
            feedback="ripple"
            radius={RADIUS.pill}
            accessibilityLabel="切换视频布局"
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
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <FlatList
        ref={listRef}
        data={feedRows}
        keyExtractor={(row) => row.key}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={7}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingHorizontal: 18,
          paddingBottom: 96,
          flexGrow: 1,
        }}
        ListHeaderComponent={header}
        renderItem={({ item: row }: { item: FeedRow }) => (
          <View style={layout === 'grid' ? { flexDirection: 'row', gap: 12 } : undefined}>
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
                  bleed={layout === 'list' ? 18 : 0}
                  onPress={() => openPlayer(item)}
                  onLongPress={(event) => handleVideoLongPress(item, event)}
                />
              </View>
            ))}
          </View>
        )}
        onEndReached={loadMore}
        onEndReachedThreshold={0.45}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            progressViewOffset={40}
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
                从第一个频道开始
              </Text>
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 13,
                  lineHeight: 20,
                  textAlign: 'center',
                  marginBottom: 20,
                }}
              >
                搜索常看的 YouTube 频道，首页会按更新时间汇总。
              </Text>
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
                <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' }}>搜索频道</Text>
              </AppPressable>
            </View>
          ) : (
            <View style={{ alignItems: 'center', paddingTop: 46 }}>
              <Ionicons name="search-outline" size={32} color={theme.colors.textTertiary} />
              <Text style={{ color: theme.colors.textSecondary, fontSize: 13, marginTop: 12 }}>
                {filter === 'watching'
                  ? '已加载的视频里还没有看到一半的内容'
                  : '没有找到匹配的视频'}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          visible.length > 0 ? (
            <View style={{ paddingTop: 14, paddingBottom: 8, alignItems: 'center', gap: 6 }}>
              {loadingMore ? <ActivityIndicator size="small" color={theme.colors.primary} /> : null}
              <Text style={{ color: theme.colors.textTertiary, fontSize: 11 }}>
                {hasMore
                  ? `已加载 ${visible.length}${
                      total > visible.length
                        ? ` / ${Math.max(total, visible.length)}`
                        : ''
                    } 条 · 上滑自动加载更多`
                  : `已加载全部 ${visible.length} 条`}
                {updatedAt ? ` · ${relativeTime(updatedAt)}更新` : ''}
              </Text>
            </View>
          ) : (
            <View />
          )
        }
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      />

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
            <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' }}>
              {refreshToast}
            </Text>
          </View>
        </View>
      ) : null}

      <Modal
        visible={layoutMenuTransition.mounted}
        transparent
        animationType="none"
        hardwareAccelerated
        statusBarTranslucent
        onRequestClose={() => setLayoutMenu(false)}
      >
        <View style={{ flex: 1 }}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setLayoutMenu(false)} />
          <Animated.View
            style={[
              styles.layoutPopover,
              {
                top: layoutAnchor.top,
                right: layoutAnchor.right,
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              },
              layoutMenuTransition.animatedStyle,
            ]}
          >
            {LAYOUTS.map((option) => {
              const active = layout === option.id;
              return (
                <AppPressable
                  key={option.id}
                  onPress={() => {
                    patchSettings({ discoverLayout: option.id });
                    setLayoutMenu(false);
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
                    {option.label}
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
      />
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 2,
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
    width: 58,
    height: 58,
    borderRadius: RADIUS.pill,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  continueCard: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
    marginTop: 10,
  },
  continueThumb: {
    width: 112,
    aspectRatio: 16 / 9,
    borderRadius: innerRadius(RADIUS.card, 10),
    ...CONTINUOUS_CORNER,
    backgroundColor: '#1B1B19',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
    marginBottom: 8,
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
