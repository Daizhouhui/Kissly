import { useCallback, useEffect, useMemo, useRef, useState, type ElementRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { err, ok, type Result } from '@/src/core/foundation';
import { FONT_SIZE, FONT_WEIGHT, RADIUS, TYPE_SCALE } from '@/src/core/foundation/tokens';
import type { VideoItem } from '@/src/core/library';
import { useI18n } from '@/src/app/i18n/useI18n';
import { feed, learning, subscriptions } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { useAndroidBackHandler } from '@/src/app/hooks/useAndroidBackHandler';
import { displayTitle, useTranslatedTitles } from '@/src/app/hooks/useTranslatedTitles';
import { asHref, parseChannelParams, playerHref } from '@/src/app/nav/routes';
import { presentError } from '@/src/app/errors/presentError';
import {
  fetchChannelPlaylistsPage,
  fetchPlaylistVideosPage,
  type ChannelPlaylist,
} from '@/src/app/facades/youtubeFacade';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { useTriggerRefs } from '@/src/app/a11y/triggerRefs';
import { focusView } from '@/src/app/a11y/focus';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  EmptyState,
  ErrorState,
  InlineError,
  NavHeader,
  SegmentedControl,
  Skeleton,
  SkeletonList,
} from '@/src/ui/components/index';
import { ChannelAvatar } from '@/src/app/screens/shared/ChannelAvatar';
import { VideoCard } from '@/src/app/screens/shared/VideoCard';
import { VideoActionSheet } from '@/src/app/screens/shared/VideoActionSheet';
import { useVideoActions } from '@/src/app/screens/shared/useVideoActions';
import type { VideoPanelEntity } from '@/src/app/screens/shared/videoActions';

type ChannelTab = 'latest' | 'popular' | 'playlists';

type ChannelFeedState = {
  items: VideoItem[];
  exhausted: boolean;
};

export default function ChannelScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const rawParams = useLocalSearchParams();
  const params = useMemo(
    () => parseChannelParams(rawParams as Record<string, unknown>),
    [rawParams],
  );
  const channelId = params?.channelId ?? '';
  const [tab, setTab] = useState<ChannelTab>('latest');
  const [channelFeed, setChannelFeed] = useState<ChannelFeedState>({ items: [], exhausted: false });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [subBusy, setSubBusy] = useState(false);
  const [playlists, setPlaylists] = useState<ChannelPlaylist[]>([]);
  const [playlistContinuation, setPlaylistContinuation] = useState<string | undefined>(undefined);
  const [playlistLoaded, setPlaylistLoaded] = useState(false);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [playlistError, setPlaylistError] = useState<unknown>(null);
  const [playlistMore, setPlaylistMore] = useState(false);
  const [openPlaylist, setOpenPlaylist] = useState<ChannelPlaylist | null>(null);
  const [playlistVideos, setPlaylistVideos] = useState<VideoItem[]>([]);
  const [playlistVideoContinuation, setPlaylistVideoContinuation] = useState<string | undefined>(
    undefined,
  );
  const [playlistVideoLoading, setPlaylistVideoLoading] = useState(false);
  const [playlistVideoError, setPlaylistVideoError] = useState<unknown>(null);
  const [playlistVideoMore, setPlaylistVideoMore] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const loadingMoreRef = useRef(false);
  const playlistModalRef = useRef<ElementRef<typeof View> | null>(null);
  const { getRef } = useTriggerRefs();

  useEffect(() => {
    if (openPlaylist) focusView(playlistModalRef);
  }, [openPlaylist]);

  useAndroidBackHandler(() => {
    if (openPlaylist) {
      setOpenPlaylist(null);
      return true;
    }
    return false;
  }, openPlaylist !== null);

  const channelResource = useAsyncResource(async (): Promise<Result<ChannelFeedState>> => {
    if (!channelId) return ok({ items: [], exhausted: true });
    const result = await feed.loadChannelFeed(channelId, { force: refreshNonce > 0 });
    if (!result.ok) return err(result.error);
    return ok({ items: result.value.items, exhausted: result.value.exhausted });
  }, [channelId, refreshNonce]);

  useEffect(() => {
    if (channelResource.state.status === 'data') setChannelFeed(channelResource.state.value);
  }, [channelResource.state]);

  const historyResource = useAsyncResource(() => learning.history.list(), []);
  const historyById = useMemo(() => {
    const items = historyResource.state.status === 'data' ? historyResource.state.value : [];
    return new Map(items.map((item) => [item.videoId, item]));
  }, [historyResource.state]);
  const favoritesResource = useAsyncResource(() => learning.favorites.list(), []);
  const favoriteIds = useMemo(() => {
    const ids = new Set<string>();
    if (favoritesResource.state.status === 'data') {
      for (const item of favoritesResource.state.value) ids.add(item.videoId);
    }
    return ids;
  }, [favoritesResource.state]);

  useEffect(() => {
    if (!channelId) return;
    let active = true;
    void subscriptions.get(channelId).then((result) => {
      if (active && result.ok) setSubscribed(Boolean(result.value));
    });
    return () => {
      active = false;
    };
  }, [channelId]);

  const loadPlaylists = useCallback(
    async (more: boolean) => {
      if (!channelId) return;
      if (more) setPlaylistMore(true);
      else setPlaylistLoading(true);
      setPlaylistError(null);
      try {
        const page = await fetchChannelPlaylistsPage(channelId, {
          continuation: more ? playlistContinuation : undefined,
          force: !more,
        });
        setPlaylists((prev) => (more ? [...prev, ...page.items] : page.items));
        setPlaylistContinuation(page.continuation);
        setPlaylistLoaded(true);
      } catch (error) {
        setPlaylistError(error);
      } finally {
        setPlaylistLoading(false);
        setPlaylistMore(false);
      }
    },
    [channelId, playlistContinuation],
  );

  useEffect(() => {
    if (tab === 'playlists' && !playlistLoaded && !playlistLoading && channelId) {
      void loadPlaylists(false);
    }
  }, [tab, playlistLoaded, playlistLoading, channelId, loadPlaylists]);

  const loadPlaylistVideos = useCallback(
    async (playlist: ChannelPlaylist, more: boolean, continuation?: string) => {
      if (more) setPlaylistVideoMore(true);
      else setPlaylistVideoLoading(true);
      setPlaylistVideoError(null);
      try {
        const page = await fetchPlaylistVideosPage(playlist.playlistId, {
          continuation: more ? continuation : undefined,
          channelId,
          channelTitle: params?.title,
          channelAvatar: params?.avatar,
        });
        const mapped: VideoItem[] = page.items.map((item) => ({
          videoId: item.videoId,
          title: item.title,
          channelId: item.channelId || channelId,
          channelTitle: item.channelTitle || params?.title || '',
          channelAvatar: item.channelAvatar || params?.avatar,
          published: item.published,
          thumbnail: item.thumbnail,
          duration: item.duration,
          viewCount: item.viewCount,
          isShort: item.isShort,
        }));
        setPlaylistVideos((prev) => (more ? [...prev, ...mapped] : mapped));
        setPlaylistVideoContinuation(page.continuation);
      } catch (error) {
        setPlaylistVideoError(error);
      } finally {
        setPlaylistVideoLoading(false);
        setPlaylistVideoMore(false);
      }
    },
    [channelId, params?.title, params?.avatar],
  );

  const latestItems = useMemo(
    () => [...channelFeed.items].sort((a, b) => b.published - a.published),
    [channelFeed.items],
  );
  const popularItems = useMemo(
    () =>
      [...channelFeed.items].sort(
        (a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0) || b.published - a.published,
      ),
    [channelFeed.items],
  );
  const visibleVideos = tab === 'popular' ? popularItems : latestItems;
  const translated = useTranslatedTitles(visibleVideos.map((item) => item.title));

  const openVideo = (item: VideoItem) => {
    const saved = historyById.get(item.videoId);
    router.push(
      asHref(
        playerHref({
          videoId: item.videoId,
          title: item.title,
          author: item.channelTitle || params?.title,
          poster: item.thumbnail,
          startAt:
            saved?.resumeAt && saved.resumeAt > 0 ? String(Math.floor(saved.resumeAt)) : undefined,
        }),
      ),
    );
  };

  const [panelEntity, setPanelEntity] = useState<VideoPanelEntity | null>(null);

  const fallbackEntity: VideoPanelEntity = {
    kind: 'video',
    video: { videoId: '', title: '', channelTitle: '', channelId: '', published: 0, thumbnail: '' },
    isFavorite: false,
  };

  const { actions: rawActions, dispatch } = useVideoActions({
    entity: panelEntity ?? fallbackEntity,
    onFavoriteChanged: () => {
      void favoritesResource.reload();
    },
    onHistoryChanged: () => {
      void historyResource.reload();
    },
  });

  // 频道页自身即频道上下文：「查看频道」动作在此页裁剪，不展示。
  const actions = useMemo(
    () => rawActions.filter((action) => action.id !== 'openChannel'),
    [rawActions],
  );
  const panelTitle = panelEntity ? panelEntity.video.title : undefined;

  const toggleSubscription = async () => {
    if (!channelId || !params) return;
    setSubBusy(true);
    const title = params.title ?? t('channel.handleFallback');
    if (subscribed) {
      const result = await subscriptions.remove(channelId);
      setSubBusy(false);
      if (result.ok) {
        setSubscribed(false);
        toast.success(t('channel.unsubscribeSuccess', { title }));
      } else {
        toast.error(
          t('channel.subscribeFailed', { message: presentError(result.error, t).message }),
        );
      }
      return;
    }
    const result = await subscriptions.add({
      channelId,
      title,
      handle: params.handle,
      avatar: params.avatar,
      subscriberCount: params.subscribers,
      videoCount: params.videos,
      addedAt: Date.now(),
    });
    setSubBusy(false);
    if (result.ok) {
      setSubscribed(true);
      toast.success(t('channel.subscribeSuccess', { title }));
    } else {
      toast.error(t('channel.subscribeFailed', { message: presentError(result.error, t).message }));
    }
  };

  const loadMoreVideos = async () => {
    if (!channelId || loadingMoreRef.current || channelFeed.exhausted) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setMoreError(null);
    const result = await feed.loadMoreChannel(channelId);
    loadingMoreRef.current = false;
    setLoadingMore(false);
    if (!result.ok) {
      setMoreError(result.error);
      return;
    }
    if (result.value.items.length > 0) {
      setChannelFeed((prev) => ({
        items: [...prev.items, ...result.value.items],
        exhausted: result.value.exhausted,
      }));
    } else {
      setChannelFeed((prev) => ({ ...prev, exhausted: true }));
    }
  };

  if (!params) {
    return (
      <View
        style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top }]}
      >
        <NavHeader title={t('channel.title')} onBack={() => router.back()} />
        <EmptyState
          icon="alert-circle-outline"
          title={t('channel.missingId')}
          body={t('channel.missingIdBody')}
          actionLabel={t('common.back')}
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const title = params.title ?? t('channel.handleFallback');
  const subtitleParts = [
    params.handle,
    params.subscribers ? `${t('channel.subscribers')} ${params.subscribers}` : '',
    params.videos ? `${t('channel.videos')} ${params.videos}` : '',
  ].filter(Boolean);

  const header = (
    <View>
      <View style={styles.profile}>
        <ChannelAvatar uri={params.avatar} name={title} size={92} />
        <Text
          accessibilityRole="header"
          accessibilityLabel={title}
          numberOfLines={2}
          style={[styles.channelTitle, { color: theme.colors.text }]}
        >
          {title}
        </Text>
        {subtitleParts.length > 0 ? (
          <Text
            accessibilityLabel={subtitleParts.join(' · ')}
            numberOfLines={1}
            style={[styles.channelMeta, { color: theme.colors.textSecondary }]}
          >
            {subtitleParts.join(' · ')}
          </Text>
        ) : null}
        <AppButton
          label={subscribed ? t('channel.subscribed') : t('channel.subscribe')}
          tone={subscribed ? 'secondary' : 'primary'}
          busy={subBusy}
          onPress={() => void toggleSubscription()}
          accessibilityLabel={
            subscribed
              ? t('a11y.unsubscribeButton', { title })
              : t('a11y.subscribeButton', { title })
          }
          style={[styles.subscribeButton, styles.pillButton]}
        />
      </View>
      <SegmentedControl
        options={[
          { value: 'latest', label: t('channel.sortLatest') },
          { value: 'popular', label: t('channel.sortPopular') },
          { value: 'playlists', label: t('channel.playlists') },
        ]}
        value={tab}
        onChange={setTab}
        accessibilityLabel={t('channel.title')}
      />
    </View>
  );

  const profileSkeleton = (
    <View>
      <View style={styles.profile}>
        <Skeleton width={92} height={92} shape="circle" />
        <Skeleton width="58%" height={20} radius={8} style={styles.profileTitle} />
        <Skeleton width="42%" height={12} radius={6} />
        <Skeleton width={150} height={38} radius={RADIUS.pill} style={styles.subscribeButton} />
      </View>
      <Skeleton width="100%" height={44} radius={RADIUS.control} />
    </View>
  );

  const renderVideos = () => {
    if (channelResource.state.status === 'loading') {
      return (
        <View style={[styles.flex, styles.listContent]}>
          {profileSkeleton}
          <SkeletonList variant="videoRow" count={6} />
        </View>
      );
    }
    if (channelResource.state.status === 'error') {
      return (
        <ErrorState
          error={channelResource.state.error}
          title={t('channel.errorTitle')}
          onRetry={() => setRefreshNonce((value) => value + 1)}
        />
      );
    }
    if (visibleVideos.length === 0) {
      return (
        <EmptyState
          icon="videocam-off-outline"
          title={t('channel.emptyTitle')}
          body={t('channel.emptyBody')}
          actionLabel={t('common.retry')}
          onAction={() => setRefreshNonce((value) => value + 1)}
        />
      );
    }
    return (
      <FlatList
        data={visibleVideos}
        keyExtractor={(item) => item.videoId}
        ListHeaderComponent={header}
        renderItem={({ item }) => {
          const display = displayTitle(item.title, translated);
          return (
            <VideoCard
              video={{
                videoId: item.videoId,
                title: display.primary,
                secondaryTitle: display.secondary,
                channelTitle: item.channelTitle,
                thumbnail: item.thumbnail,
                duration: item.duration,
                progress: historyById.get(item.videoId)?.progress,
                published: item.published,
              }}
              onPress={() => openVideo(item)}
              onLongPress={() =>
                setPanelEntity({
                  kind: 'video',
                  video: item,
                  isFavorite: favoriteIds.has(item.videoId),
                })
              }
              triggerRef={getRef(item.videoId)}
            />
          );
        }}
        onEndReached={() => void loadMoreVideos()}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          <View style={styles.footer}>
            {loadingMore ? <ActivityIndicator color={theme.colors.primary} /> : null}
            {moreError ? (
              <InlineError error={moreError} onRetry={() => void loadMoreVideos()} />
            ) : null}
            {!loadingMore && !moreError ? (
              <Text style={[styles.footerText, { color: theme.colors.textTertiary }]}>
                {channelFeed.exhausted
                  ? t('channel.exhausted', { count: channelFeed.items.length })
                  : t('channel.loadMore')}
              </Text>
            ) : null}
          </View>
        }
        contentContainerStyle={[styles.listContent, { paddingBottom: 40 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
      />
    );
  };

  const renderPlaylists = () => {
    if (playlistLoading) return <SkeletonList variant="textCard" count={6} showIcon />;
    if (playlistError) {
      return (
        <ErrorState
          error={playlistError}
          title={t('channel.playlistFailed')}
          onRetry={() => void loadPlaylists(false)}
        />
      );
    }
    if (playlists.length === 0) {
      return <EmptyState icon="albums-outline" title={t('channel.playlistNone')} />;
    }
    return (
      <FlatList
        data={playlists}
        keyExtractor={(item) => item.playlistId}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              setOpenPlaylist(item);
              setPlaylistVideos([]);
              setPlaylistVideoContinuation(undefined);
              void loadPlaylistVideos(item, false);
            }}
            accessibilityRole="button"
            accessibilityLabel={[
              t('a11y.playlistButton', { title: item.title }),
              item.videoCount ? t('channel.playlistVideos', { count: item.videoCount }) : '',
            ]
              .filter(Boolean)
              .join('，')}
            style={({ pressed }) => [
              styles.playlistRow,
              { borderBottomColor: theme.colors.divider, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <View style={styles.flex}>
              <Text numberOfLines={2} style={[styles.playlistTitle, { color: theme.colors.text }]}>
                {item.title}
              </Text>
              {item.videoCount ? (
                <Text style={[styles.playlistMeta, { color: theme.colors.textTertiary }]}>
                  {t('channel.playlistVideos', { count: item.videoCount })}
                </Text>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textTertiary} />
          </Pressable>
        )}
        onEndReached={() => {
          if (playlistContinuation && !playlistMore) void loadPlaylists(true);
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          <View style={styles.footer}>
            {playlistMore ? <ActivityIndicator color={theme.colors.primary} /> : null}
            <Text style={[styles.footerText, { color: theme.colors.textTertiary }]}>
              {t('channel.playlistCount', { count: playlists.length })}
            </Text>
          </View>
        }
        contentContainerStyle={[styles.listContent, { paddingBottom: 40 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
      />
    );
  };

  return (
    <View
      style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top }]}
    >
      <NavHeader title={title} onBack={() => router.back()} />
      <View style={styles.flex}>{tab === 'playlists' ? renderPlaylists() : renderVideos()}</View>

      <Modal
        visible={Boolean(openPlaylist)}
        animationType={reducedMotion ? 'none' : 'slide'}
        onRequestClose={() => setOpenPlaylist(null)}
      >
        <View
          ref={playlistModalRef}
          accessibilityViewIsModal
          style={[
            styles.modalRoot,
            { backgroundColor: theme.colors.background, paddingTop: insets.top },
          ]}
        >
          <NavHeader
            title={openPlaylist?.title ?? t('channel.playlist')}
            onBack={() => setOpenPlaylist(null)}
          />
          {playlistVideoLoading ? (
            <SkeletonList variant="videoRow" count={6} />
          ) : playlistVideoError ? (
            <ErrorState
              error={playlistVideoError}
              title={t('channel.playlistFailed')}
              onRetry={() => openPlaylist && void loadPlaylistVideos(openPlaylist, false)}
            />
          ) : playlistVideos.length === 0 ? (
            <EmptyState icon="videocam-off-outline" title={t('channel.playlistEmpty')} />
          ) : (
            <FlatList
              data={playlistVideos}
              keyExtractor={(item) => item.videoId}
              renderItem={({ item }) => (
                <VideoCard
                  video={{
                    videoId: item.videoId,
                    title: item.title,
                    channelTitle: item.channelTitle,
                    thumbnail: item.thumbnail,
                    duration: item.duration,
                    progress: historyById.get(item.videoId)?.progress,
                    published: item.published,
                  }}
                  onPress={() => {
                    setOpenPlaylist(null);
                    openVideo(item);
                  }}
                  onLongPress={() =>
                    setPanelEntity({
                      kind: 'video',
                      video: item,
                      isFavorite: favoriteIds.has(item.videoId),
                    })
                  }
                  triggerRef={getRef(item.videoId)}
                />
              )}
              onEndReached={() => {
                if (openPlaylist && playlistVideoContinuation && !playlistVideoMore) {
                  void loadPlaylistVideos(openPlaylist, true, playlistVideoContinuation);
                }
              }}
              onEndReachedThreshold={0.4}
              ListFooterComponent={
                playlistVideoMore ? <ActivityIndicator color={theme.colors.primary} /> : undefined
              }
              contentContainerStyle={[styles.listContent, { paddingBottom: 40 + insets.bottom }]}
              showsVerticalScrollIndicator={false}
              initialNumToRender={6}
              maxToRenderPerBatch={8}
              windowSize={7}
              removeClippedSubviews
            />
          )}
        </View>
      </Modal>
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
  listContent: { paddingHorizontal: 20, maxWidth: 720, width: '100%', alignSelf: 'center' },
  profile: { alignItems: 'center', paddingTop: 8, paddingBottom: 18, gap: 6 },
  profileTitle: { marginTop: 8 },
  channelTitle: {
    fontSize: FONT_SIZE.display,
    fontWeight: FONT_WEIGHT.heavy,
    textAlign: 'center',
    marginTop: 8,
    letterSpacing: -0.5,
    flexShrink: 1,
    maxWidth: '100%',
  },
  channelMeta: {
    ...TYPE_SCALE.rowDescription,
    textAlign: 'center',
    flexShrink: 1,
    maxWidth: '100%',
  },
  subscribeButton: { marginTop: 12, minWidth: 150 },
  pillButton: { borderRadius: RADIUS.pill },
  footer: { alignItems: 'center', paddingVertical: 18, gap: 8 },
  footerText: { ...TYPE_SCALE.fieldHelper },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    minHeight: 64,
  },
  playlistTitle: { ...TYPE_SCALE.rowTitle },
  playlistMeta: { ...TYPE_SCALE.rowDescription, marginTop: 3 },
  modalRoot: { flex: 1 },
});
