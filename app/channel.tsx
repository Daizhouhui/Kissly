import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppStore } from '../src/core/store';
import { VideoItem } from '../src/core/types';
import { resumeTarget } from '../src/core/watchProgress';
import { fetchChannelDescription } from '../src/core/youtube/channel';
import {
  ChannelPlaylist,
  fetchChannelPlaylistsPage,
  fetchPlaylistVideosPage,
  parseCountLabel,
} from '../src/core/youtube/channelVideos';
import { fetchPlaylistFeed } from '../src/core/youtube/rss';
import { useChannelFeed } from '../src/hooks/useChannelFeed';
import { useTranslatedTitles } from '../src/hooks/useTranslatedTitles';
import { CONTINUOUS_CORNER, RADIUS } from '../src/tokens';
import { AppPressable } from '../src/ui/app-pressable';
import { NavHeader } from '../src/ui/components';
import {
  ChannelDescriptionSkeleton,
  PlaylistListSkeleton,
  VideoListSkeleton,
} from '../src/ui/ContentSkeletons';
import { NetworkErrorState, InlineRetryNotice } from '../src/ui/NetworkErrorState';
import { useAppTheme } from '../src/ui/theme';
import { usePageAmbient } from '../src/ui/root-background';
import { VideoListCard } from '../src/ui/VideoListCard';
import { upgradeYoutubeAvatarUrl } from '../src/ui/youtube-avatar-url';
import { tr } from '../src/core/i18n';
import { useI18n } from '../src/ui/use-i18n';


function formatCount(value?: number) {
  if (value === undefined || value === null) return '';
  if (value >= 100000000) {
    return tr("{value}亿", {
      value: (value / 100000000).toFixed(1).replace(/\.0$/, ''),
    });
  }
  if (value >= 10000) {
    return tr("{value}万", {
      value: (value / 10000).toFixed(1).replace(/\.0$/, ''),
    });
  }
  return String(value);
}

export default function ChannelScreen() {
  useI18n();
  const theme = useAppTheme();
  usePageAmbient({});
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    channelId?: string;
    title?: string;
    avatar?: string;
    handle?: string;
    subscribers?: string;
    videos?: string;
  }>();
  const channelId = String(params.channelId ?? '');
  const title = String(params.title ?? tr("频道"));
  const avatar = upgradeYoutubeAvatarUrl(params.avatar) || String(params.avatar ?? '');
  const handle = String(params.handle ?? '');
  const subscribers = String(params.subscribers ?? '');
  const videos = String(params.videos ?? '');
  const subscriptions = useAppStore((state) => state.subscriptions);
  const history = useAppStore((state) => state.history);
  const addSubscription = useAppStore((state) => state.addSubscription);
  const removeSubscription = useAppStore((state) => state.removeSubscription);
  const subscribed = subscriptions.some((sub) => sub.channelId === channelId);
  const savedById = useMemo(
    () => new Map(history.map((item) => [item.videoId, item])),
    [history]
  );

  const {
    items,
    loading,
    loadingMore,
    channelInfo,
    hasMore,
    error,
    loadIssue,
    retry,
    loadMore,
  } = useChannelFeed(channelId, {
    channelTitle: title,
    channelAvatar: avatar || undefined,
    enabled: Boolean(channelId),
  });

  const [description, setDescription] = useState('');
  const [descriptionLoading, setDescriptionLoading] = useState(false);
  const [expandDescription, setExpandDescription] = useState(false);
  const [tab, setTab] = useState<'latest' | 'popular' | 'playlists'>('latest');
  const [playlists, setPlaylists] = useState<ChannelPlaylist[]>([]);
  const [playlistsContinuation, setPlaylistsContinuation] = useState<string | undefined>();
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [playlistLoadingMore, setPlaylistLoadingMore] = useState(false);
  const [playlistError, setPlaylistError] = useState('');
  const [selectedPlaylist, setSelectedPlaylist] = useState<ChannelPlaylist | null>(null);
  const [playlistItems, setPlaylistItems] = useState<VideoItem[]>([]);
  const translatedPlaylistItems = useTranslatedTitles(playlistItems);
  const [playlistVideosContinuation, setPlaylistVideosContinuation] = useState<string | undefined>();
  const [playlistVideosLoading, setPlaylistVideosLoading] = useState(false);
  const [playlistVideosLoadingMore, setPlaylistVideosLoadingMore] = useState(false);
  const descriptionRequestRef = useRef(0);
  const playlistsRequestRef = useRef(0);
  const playlistVideosRequestRef = useRef(0);

  useEffect(() => {
    if (!channelId) {
      setDescriptionLoading(false);
      return;
    }
    setDescription('');
    setDescriptionLoading(true);
    const requestId = ++descriptionRequestRef.current;
    fetchChannelDescription(channelId)
      .then((text) => {
        if (requestId !== descriptionRequestRef.current) return;
        setDescription(text);
        setDescriptionLoading(false);
      })
      .catch(() => {
        if (requestId === descriptionRequestRef.current) setDescriptionLoading(false);
      });
    return () => {
      descriptionRequestRef.current += 1;
    };
  }, [channelId]);

  useEffect(() => {
    if (!channelId) return;
    playlistsRequestRef.current += 1;
    playlistVideosRequestRef.current += 1;
    setPlaylists([]);
    setPlaylistsContinuation(undefined);
    setPlaylistError('');
    setPlaylistLoading(false);
    setPlaylistLoadingMore(false);
    setSelectedPlaylist(null);
    setPlaylistItems([]);
    setPlaylistVideosContinuation(undefined);
    setPlaylistVideosLoading(false);
    setPlaylistVideosLoadingMore(false);
    setTab('latest');
  }, [channelId]);

  const loadPlaylists = async (force = false) => {
    if (!channelId || playlistLoading) return;
    if (!force && (playlists.length || playlistsContinuation)) return;
    const requestId = ++playlistsRequestRef.current;
    setPlaylistLoading(true);
    setPlaylistError('');
    try {
      const page = await fetchChannelPlaylistsPage(channelId, { force: true });
      if (requestId !== playlistsRequestRef.current) return;
      setPlaylists(page.items);
      setPlaylistsContinuation(page.continuation);
    } catch (reason) {
      if (requestId !== playlistsRequestRef.current) return;
      const raw = reason instanceof Error ? reason.message : String(reason);
      // 代理断开、DNS 失败这类底层报错对用户没有意义，统一换成可执行的说法。
      setPlaylistError(
        /network|fetch|timeout|timed out|abort|socket|超时|网络|连接失败/i.test(raw)
          ? tr("网络请求失败：请检查本机代理是否可用，或稍后重试。")
          : raw
      );
      setPlaylistsContinuation(undefined);
    } finally {
      if (requestId === playlistsRequestRef.current) {
        setPlaylistLoading(false);
      }
    }
  };

  const loadMorePlaylists = async () => {
    if (!channelId || !playlistsContinuation || playlistLoading || playlistLoadingMore) {
      return;
    }
    const requestId = playlistsRequestRef.current;
    setPlaylistLoadingMore(true);
    try {
      const page = await fetchChannelPlaylistsPage(channelId, {
        continuation: playlistsContinuation,
      });
      if (requestId !== playlistsRequestRef.current) return;
      setPlaylists((current) => {
        const seen = new Set(current.map((item) => item.playlistId));
        return [
          ...current,
          ...page.items.filter((item) => !seen.has(item.playlistId)),
        ];
      });
      setPlaylistsContinuation(page.continuation);
    } catch {
      // Keep the token so the next upward scroll retries it.
    } finally {
      if (requestId === playlistsRequestRef.current) {
        setPlaylistLoadingMore(false);
      }
    }
  };

  const openPlaylist = async (playlist: ChannelPlaylist) => {
    const requestId = ++playlistVideosRequestRef.current;
    setSelectedPlaylist(playlist);
    setPlaylistItems([]);
    setPlaylistVideosContinuation(undefined);
    setPlaylistVideosLoading(true);
    try {
      const page = await fetchPlaylistVideosPage(playlist.playlistId, {
        channelId,
        channelTitle: title,
        channelAvatar: avatar || undefined,
      });
      if (requestId !== playlistVideosRequestRef.current) return;
      setPlaylistItems(page.items);
      setPlaylistVideosContinuation(page.continuation);
    } catch {
      try {
        const videos = await fetchPlaylistFeed(playlist.playlistId);
        if (requestId !== playlistVideosRequestRef.current) return;
        setPlaylistItems(videos);
        setPlaylistVideosContinuation(undefined);
      } catch {
        if (requestId !== playlistVideosRequestRef.current) return;
        setPlaylistItems([]);
      }
    } finally {
      if (requestId === playlistVideosRequestRef.current) {
        setPlaylistVideosLoading(false);
      }
    }
  };

  const loadMorePlaylist = async () => {
    if (
      !selectedPlaylist ||
      !playlistVideosContinuation ||
      playlistVideosLoadingMore ||
      playlistVideosLoading
    ) {
      return;
    }
    const requestId = playlistVideosRequestRef.current;
    setPlaylistVideosLoadingMore(true);
    try {
      const page = await fetchPlaylistVideosPage(selectedPlaylist.playlistId, {
        continuation: playlistVideosContinuation,
        channelId,
        channelTitle: title,
        channelAvatar: avatar || undefined,
      });
      if (requestId !== playlistVideosRequestRef.current) return;
      setPlaylistItems((current) => {
        const seen = new Set(current.map((item) => item.videoId));
        return [...current, ...page.items.filter((item) => !seen.has(item.videoId))];
      });
      setPlaylistVideosContinuation(page.continuation);
    } catch {
      // Keep the token so the user can retry after a transient failure.
    } finally {
      if (requestId === playlistVideosRequestRef.current) {
        setPlaylistVideosLoadingMore(false);
      }
    }
  };

  const toggleSubscription = () => {
    if (!channelId) return;
    if (subscribed) {
      removeSubscription(channelId);
    } else {
      addSubscription({
        channelId,
        title,
        handle: handle || undefined,
        avatar: avatar || undefined,
        subscriberCount:
          formatCount(subscriberTotal) || subscribers || undefined,
        videoCount: formatCount(videoTotal) || videos || undefined,
        addedAt: Date.now(),
      });
    }
  };

  const openVideo = (item: VideoItem) => {
    const saved = savedById.get(item.videoId);
    const startAt = saved ? resumeTarget(saved) : 0;
    router.push({
      pathname: '/player',
      params: {
        videoId: item.videoId,
        title: item.title,
        author: title,
        ...(startAt > 0 ? { startAt: String(startAt) } : {}),
      },
    } as any);
  };

  const latestItems = [...items].sort((a, b) => b.published - a.published);
  const popularItems = [...items].sort(
    (a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0) || b.published - a.published
  );
  const videoTotal =
    channelInfo?.videoCount ?? parseCountLabel(videos);
  const subscriberTotal =
    channelInfo?.subscriberCount ?? parseCountLabel(subscribers);
  const handleText = channelInfo?.handle ?? handle;
  const descriptionText = description || channelInfo?.description || '';
  const videoData = tab === 'latest' ? latestItems : tab === 'popular' ? popularItems : [];
  const listData: (VideoItem | ChannelPlaylist)[] =
    tab === 'playlists' ? playlists : videoData;

  const header = (
    <View>
      <View style={{ alignItems: 'center', paddingTop: 4 }}>
        {avatar ? (
          <Image
            source={{ uri: avatar }}
            style={{ width: 110, height: 110, borderRadius: RADIUS.pill, ...CONTINUOUS_CORNER } as any}
            contentFit="cover"
            transition={180}
          />
        ) : (
          <View
            style={{
              width: 110,
              height: 110,
              borderRadius: RADIUS.pill,
              backgroundColor: theme.colors.primarySoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: theme.colors.primary, fontSize: 38, fontWeight: '900' }}>
              {title.slice(0, 1)}
            </Text>
          </View>
        )}
        <Text
          style={{
            color: theme.colors.text,
            fontSize: 24,
            fontWeight: '900',
            marginTop: 13,
            textAlign: 'center',
          }}
          numberOfLines={2}
        >
          {title}
        </Text>
        <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 6, textAlign: 'center' }}>
          {handleText || tr("YouTube 频道")}
        </Text>

        {videoTotal !== undefined || subscriberTotal !== undefined || items.length ? (
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: theme.colors.text }]}>
                {videoTotal !== undefined ? formatCount(videoTotal) : '-'}
              </Text>
              <Text style={[styles.statLabel, { color: theme.colors.textTertiary }]}>{tr("发布视频")}</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: theme.colors.border }]} />
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: theme.colors.text }]}>
                {subscriberTotal !== undefined ? formatCount(subscriberTotal) : '-'}
              </Text>
              <Text style={[styles.statLabel, { color: theme.colors.textTertiary }]}>{tr("订阅者")}</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: theme.colors.border }]} />
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: theme.colors.text }]}>
                {latestItems[0]
                  ? new Date(latestItems[0].published).toLocaleDateString('zh-CN', {
                      month: 'numeric',
                      day: 'numeric',
                    })
                  : '-'}
              </Text>
              <Text style={[styles.statLabel, { color: theme.colors.textTertiary }]}>{tr("最近更新")}</Text>
            </View>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
          <AppPressable
            onPress={() => {
              const first = latestItems[0];
              if (!first) return;
              openVideo(first);
            }}
            disabled={!latestItems[0]}
            tone="onColor"
            style={{
              height: 40,
              minWidth: 148,
              borderRadius: RADIUS.pill,
              ...CONTINUOUS_CORNER,
              backgroundColor: theme.colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 6,
              opacity: latestItems[0] ? 1 : 0.45,
            }}
          >
            <Ionicons name="play" size={15} color={theme.colors.onPrimary} />
            <Text style={{ color: theme.colors.onPrimary, fontSize: 13, fontWeight: '800' }}>{tr("播放最新")}</Text>
          </AppPressable>
          <AppPressable
            onPress={toggleSubscription}
            style={{
              width: 40,
              height: 40,
              borderRadius: RADIUS.pill,
              ...CONTINUOUS_CORNER,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: subscribed ? theme.colors.primarySoft : theme.colors.card,
              borderWidth: subscribed ? 1 : StyleSheet.hairlineWidth,
              borderColor: subscribed ? theme.colors.primary : theme.colors.border,
            }}
          >
            <Ionicons
              name={subscribed ? 'checkmark' : 'add'}
              size={20}
              color={subscribed ? theme.colors.primary : theme.colors.text}
            />
          </AppPressable>
        </View>

        {descriptionText ? (
          <AppPressable
            onPress={() => setExpandDescription((value) => !value)}
            feedback="ripple"
            style={{
              marginTop: 12,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: RADIUS.control,
            }}
          >
            <Text
              style={{ color: theme.colors.textSecondary, fontSize: 11.5, lineHeight: 17, textAlign: 'center' }}
              numberOfLines={expandDescription ? undefined : 2}
            >
              {descriptionText}
            </Text>
            <Text style={{ color: theme.colors.primary, fontSize: 11, fontWeight: '700', marginTop: 3 }}>
              {expandDescription ? tr("收起") : tr("更多")}
            </Text>
          </AppPressable>
        ) : descriptionLoading ? (
          <ChannelDescriptionSkeleton />
        ) : null}
      </View>

      {/* 最新/热门是对整个频道排序，已加载条数不代表频道总数，显示会让人
          误以为“只有 20 条”，因此只有播放列表保留计数。 */}
      <View style={[styles.tabs, { borderBottomColor: theme.colors.border }]}>
        {(
          [
            ['latest', tr("最新"), null],
            ['popular', tr("热门"), null],
            ['playlists', tr("播放列表"), playlists.length],
          ] as const
        ).map(([id, label, count]) => {
          const active = tab === id;
          return (
            <AppPressable
              key={id}
              onPress={() => {
                setTab(id);
                if (id === 'playlists') loadPlaylists();
              }}
              style={styles.tab}
            >
              <Text
                style={{
                  color: active ? theme.colors.text : theme.colors.textTertiary,
                  fontSize: 14.5,
                  fontWeight: active ? '800' : '600',
                }}
              >
                {label}
                {count ? ` ${count}` : ''}
              </Text>
              <View
                style={{
                  height: 2.5,
                  borderRadius: RADIUS.pill,
                  marginTop: 6,
                  backgroundColor: active ? theme.colors.text : 'transparent',
                  alignSelf: 'stretch',
                }}
              />
            </AppPressable>
          );
        })}
      </View>

      {error && !loadIssue ? (
        <InlineRetryNotice message={error} onRetry={() => void retry()} />
      ) : null}
    </View>
  );

  const renderPlaylistRow = (playlist: ChannelPlaylist) => (
    <AppPressable
      onPress={() => void openPlaylist(playlist)}
      feedback="ripple"
      accessibilityRole="button"
      accessibilityLabel={tr("打开播放列表 {title}", { title: playlist.title })}
      style={[styles.playlistRow, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
    >
      {playlist.thumbnail ? (
        <Image
          source={{ uri: playlist.thumbnail }}
          style={styles.playlistThumb as any}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <View style={[styles.playlistThumb, styles.playlistThumbFallback, { backgroundColor: theme.colors.primarySoft }] as any}>
          <Ionicons name="albums-outline" size={26} color={theme.colors.primary} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{ color: theme.colors.text, fontSize: 14.5, fontWeight: '800', lineHeight: 19 }}
          numberOfLines={2}
        >
          {playlist.title}
        </Text>
        <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 5 }}>
          {playlist.videoCount ? tr("{count} 个视频", { count: playlist.videoCount }) : tr("播放列表")}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.colors.textTertiary} />
    </AppPressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <NavHeader title={tr("频道")} subtitle={handleText || channelId} />
      <FlatList
        data={listData}
        keyExtractor={(item) =>
          tab === 'playlists'
            ? `playlist:${(item as ChannelPlaylist).playlistId}`
            : (item as VideoItem).videoId
        }
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40, flexGrow: 1 }}
        ListHeaderComponent={header}
        renderItem={({ item }) => {
          if (tab === 'playlists') {
            return renderPlaylistRow(item as ChannelPlaylist);
          }
          const video = item as VideoItem;
          return (
            <VideoListCard
              item={{ ...video, channelAvatar: avatar || video.channelAvatar }}
              bleed={18}
              showChannel={false}
              onPress={() => openVideo(video)}
            />
          );
        }}
        onEndReached={tab === 'playlists' ? loadMorePlaylists : loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          tab === 'playlists' ? (
            playlistLoading ? (
              <PlaylistListSkeleton count={5} />
            ) : playlistError ? (
              <NetworkErrorState
                kind="slow"
                compact
                icon="alert-circle-outline"
                title={tr("播放列表加载失败")}
                message={playlistError}
                onRetry={() => {
                  void loadPlaylists(true);
                }}
              />
            ) : (
              <ChannelEmpty
                icon="albums-outline"
                text={tr("这个频道暂时没有公开播放列表。")}
              />
            )
          ) : loading ? (
            <VideoListSkeleton variant="list" count={5} />
          ) : loadIssue ? (
            <NetworkErrorState kind={loadIssue} compact onRetry={() => void retry()} />
          ) : !error ? (
            <ChannelEmpty
              icon="videocam-outline"
              text={tr("这个频道暂时没有可读取的视频。")}
            />
          ) : undefined
        }
        ListFooterComponent={
          tab === 'playlists' ? (
            playlists.length ? (
              <View style={{ paddingVertical: 14, alignItems: 'center', gap: 6 }}>
                {playlistLoadingMore ? (
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                ) : null}
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11 }}>
                  {playlistsContinuation
                    ? tr("上滑自动加载更多")
                    : tr("共 {count} 个播放列表", { count: playlists.length })}
                </Text>
              </View>
            ) : undefined
          ) : items.length ? (
            <View style={{ paddingVertical: 14, alignItems: 'center', gap: 6 }}>
              {loadingMore ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : null}
              <Text style={{ color: theme.colors.textTertiary, fontSize: 11 }}>
                {hasMore ? tr("上滑自动加载更多") : tr("已加载全部 {count} 条", { count: items.length })}
              </Text>
            </View>
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      />

      <Modal
        visible={!!selectedPlaylist}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPlaylist(null)}
      >
        <View style={styles.modalMask}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.bg,
                paddingBottom: Math.max(16, insets.bottom),
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.colors.text, fontSize: 19, fontWeight: '900' }} numberOfLines={2}>
                  {selectedPlaylist?.title ?? tr("播放列表")}
                </Text>
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 4 }}>
                  {selectedPlaylist?.videoCount ? tr("{count} 个视频", { count: selectedPlaylist.videoCount }) : tr("播放列表")}
                </Text>
              </View>
              <AppPressable
                onPress={() => setSelectedPlaylist(null)}
                style={[styles.closeButton, { backgroundColor: theme.colors.surfaceAlt }]}
              >
                <Ionicons name="close" size={21} color={theme.colors.text} />
              </AppPressable>
            </View>
            {playlistVideosLoading && !playlistItems.length ? (
              <View style={{ paddingTop: 4 }}>
                <VideoListSkeleton variant="list" count={5} />
              </View>
            ) : (
              <FlatList
                data={translatedPlaylistItems}
                keyExtractor={(item) => item.videoId}
                onEndReached={loadMorePlaylist}
                onEndReachedThreshold={0.5}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ flexGrow: 1 }}
                renderItem={({ item }) => (
                  <VideoListCard
                    item={{ ...item, channelAvatar: avatar || item.channelAvatar }}
                    bleed={16}
                    showChannel={false}
                    onPress={() => {
                      setSelectedPlaylist(null);
                      openVideo(item);
                    }}
                  />
                )}
                ListEmptyComponent={
                  <ChannelEmpty
                    compact
                    icon="videocam-outline"
                    text={tr("这个播放列表没有可读取的视频。")}
                  />
                }
                ListFooterComponent={
                  playlistVideosLoadingMore ? (
                    <ActivityIndicator
                      color={theme.colors.primary}
                      style={{ marginVertical: 16 }}
                    />
                  ) : playlistVideosContinuation ? (
                    <Text
                      style={{
                        color: theme.colors.textTertiary,
                        fontSize: 11,
                        textAlign: 'center',
                        marginVertical: 12,
                      }}
                    >
                      {tr("上滑自动加载更多")}</Text>
                  ) : playlistItems.length ? (
                    <Text
                      style={{
                        color: theme.colors.textTertiary,
                        fontSize: 11,
                        textAlign: 'center',
                        marginVertical: 12,
                      }}
                    >
                      {tr("共")}{playlistItems.length} {tr("个视频")}</Text>
                  ) : undefined
                }
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ChannelEmpty({
  icon,
  text,
  tone = 'muted',
  compact = false,
}: {
  icon: any;
  text: string;
  tone?: 'muted' | 'danger';
  compact?: boolean;
}) {
  const theme = useAppTheme();
  const danger = tone === 'danger';
  const iconSize = compact ? 58 : 68;
  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        flexGrow: 1,
        paddingVertical: compact ? 36 : 46,
        paddingHorizontal: 20,
        width: '100%',
      }}
    >
      <View
        style={{
          width: iconSize,
          height: iconSize,
          borderRadius: RADIUS.pill,
          backgroundColor: danger ? `${theme.colors.danger}14` : theme.colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 14,
        }}
      >
        <Ionicons
          name={icon}
          size={compact ? 24 : 28}
          color={danger ? theme.colors.danger : theme.colors.primary}
        />
      </View>
      <Text
        style={{
          color: danger ? theme.colors.danger : theme.colors.textSecondary,
          fontSize: 14,
          fontWeight: '700',
          lineHeight: 20,
          textAlign: 'center',
          maxWidth: 270,
        }}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 0,
    alignSelf: 'stretch',
    paddingHorizontal: 12,
  },
  statItem: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 14, fontWeight: '800' },
  statLabel: { fontSize: 9, marginTop: 2 },
  statDivider: { width: StyleSheet.hairlineWidth, height: 22 },
  tabs: {
    flexDirection: 'row',
    marginTop: 22,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tab: { flex: 1, alignItems: 'center', paddingTop: 8 },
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
  playlistThumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalMask: { flex: 1, backgroundColor: 'rgba(0,0,0,0.32)', justifyContent: 'flex-end' },
  modalCard: {
    height: '86%',
    borderTopLeftRadius: RADIUS.modal,
    borderTopRightRadius: RADIUS.modal,
    ...CONTINUOUS_CORNER,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 12 },
  closeButton: { width: 38, height: 38, borderRadius: RADIUS.pill, ...CONTINUOUS_CORNER, alignItems: 'center', justifyContent: 'center' },
});
