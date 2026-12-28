import type { FavoriteItem, HistoryItem, VideoItem } from './types';

function fallbackThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function historyToVideoItem(item: HistoryItem): VideoItem {
  return {
    videoId: item.videoId,
    title: item.title,
    channelId: '',
    channelTitle: item.author || 'YouTube',
    published: item.lastWatchedAt ?? item.savedAt,
    thumbnail: item.thumbnail || fallbackThumbnail(item.videoId),
    duration: item.duration,
  };
}

export function favoriteToVideoItem(item: FavoriteItem): VideoItem {
  return {
    videoId: item.videoId,
    title: item.title,
    channelId: '',
    channelTitle: item.author || 'YouTube',
    published: item.savedAt,
    thumbnail: item.thumbnail || fallbackThumbnail(item.videoId),
    duration: item.duration,
  };
}
