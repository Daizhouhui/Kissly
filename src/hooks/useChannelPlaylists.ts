import { useEffect, useRef, useState } from 'react';

import { tr } from '@/src/core/i18n';
import type { VideoItem } from '@/src/core/types';
import { fetchChannelDescription } from '@/src/core/youtube/channel';
import {
  type ChannelPlaylist,
  fetchChannelPlaylistsPage,
  fetchPlaylistVideosPage,
} from '@/src/core/youtube/channelVideos';
import { fetchPlaylistFeed } from '@/src/core/youtube/rss';
import { useTranslatedTitles } from '@/src/hooks/useTranslatedTitles';

/**
 * 频道页里「简介 + 播放列表」这一整块数据逻辑：
 * 三个分页请求各自带 requestId 守卫（切频道后就地作废），
 * 页面只负责渲染，不再自己管 12 个 state 和 3 个 ref。
 */
export function useChannelPlaylists(
  channelId: string,
  {
    title,
    avatar,
  }: {
    title: string;
    avatar?: string;
  }
) {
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
  const [playlistVideosContinuation, setPlaylistVideosContinuation] = useState<
    string | undefined
  >();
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
          ? tr('网络请求失败：请检查本机代理是否可用，或稍后重试。')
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
        return [...current, ...page.items.filter((item) => !seen.has(item.playlistId))];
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

  const closePlaylist = () => {
    playlistVideosRequestRef.current += 1;
    setSelectedPlaylist(null);
    setPlaylistItems([]);
    setPlaylistVideosContinuation(undefined);
    setPlaylistVideosLoading(false);
    setPlaylistVideosLoadingMore(false);
  };

  return {
    description,
    descriptionLoading,
    expandDescription,
    setExpandDescription,
    tab,
    setTab,
    playlists,
    playlistLoading,
    playlistLoadingMore,
    playlistError,
    hasMorePlaylists: Boolean(playlistsContinuation),
    loadPlaylists,
    loadMorePlaylists,
    selectedPlaylist,
    playlistItems,
    translatedPlaylistItems,
    playlistVideosLoading,
    playlistVideosLoadingMore,
    hasMorePlaylistVideos: Boolean(playlistVideosContinuation),
    openPlaylist,
    loadMorePlaylist,
    closePlaylist,
  };
}