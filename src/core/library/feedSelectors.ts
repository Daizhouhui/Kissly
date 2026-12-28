import { inContinueWatching } from '../learning';
import type {
  FeedFilter,
  FeedLayout,
  FeedRow,
  HistoryItem,
  Subscription,
  VideoItem,
} from './types';

/**
 * Home feed data layer (pure functions): raw store data → view shapes.
 * No React, no styles; pages only render the result.
 */

const FALLBACK_THUMBNAIL = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

/** History indexed by videoId so a feed row knows it was watched. */
export function indexHistoryById(history: HistoryItem[]): Map<string, HistoryItem> {
  const map = new Map<string, HistoryItem>();
  for (const entry of history) map.set(entry.videoId, entry);
  return map;
}

/** History entries still in "continue watching" (store order, newest first). */
export function selectWatchingEntries(history: HistoryItem[]): HistoryItem[] {
  return history.filter(inContinueWatching);
}

/** Video pool indexed by videoId to enrich history entries. */
export function indexVideoPool(items: VideoItem[]): Map<string, VideoItem> {
  const map = new Map<string, VideoItem>();
  for (const item of items) map.set(item.videoId, item);
  return map;
}

/** Subscriptions indexed by title: history stores author names only. */
export function indexSubscriptionsByTitle(
  subscriptions: Subscription[],
): Map<string, Subscription> {
  const map = new Map<string, Subscription>();
  for (const sub of subscriptions) map.set(sub.title, sub);
  return map;
}

/**
 * "Watching" lists history entries regardless of the subscribed pool;
 * subscribed channels still enrich them with full metadata (duration,
 * published time, avatar).
 */
export function buildWatchingItems(
  watching: HistoryItem[],
  pool: Map<string, VideoItem>,
  subsByTitle: Map<string, Subscription>,
): VideoItem[] {
  return watching.map((entry) => {
    const known = pool.get(entry.videoId);
    const sub = subsByTitle.get(entry.author);
    return {
      videoId: entry.videoId,
      title: entry.title || known?.title || entry.videoId,
      channelId: known?.channelId ?? sub?.channelId ?? '',
      channelTitle: entry.author || known?.channelTitle || sub?.title || '',
      channelAvatar: known?.channelAvatar ?? sub?.avatar,
      published: known?.published ?? entry.lastWatchedAt,
      thumbnail: entry.thumbnail || known?.thumbnail || FALLBACK_THUMBNAIL(entry.videoId),
      duration: entry.duration ?? known?.duration,
    };
  });
}

/** Visible sequence for the active tab. */
export function selectVisibleItems(
  filter: FeedFilter,
  items: VideoItem[],
  watchingItems: VideoItem[],
): VideoItem[] {
  return filter === 'watching' ? watchingItems : items;
}

/**
 * Split visible items into rows. Always a single-column FlatList: grid is
 * "two per row", so switching list/grid/large never rebuilds the list.
 */
export function buildFeedRows(visible: VideoItem[], layout: FeedLayout): FeedRow[] {
  if (layout !== 'grid') {
    return visible.map((item) => ({ key: item.videoId, items: [item] }));
  }
  const rows: FeedRow[] = [];
  for (let index = 0; index < visible.length; index += 2) {
    const pair = visible.slice(index, index + 2);
    rows.push({ key: pair.map((item) => item.videoId).join('|'), items: pair });
  }
  return rows;
}

/**
 * Identity signature of the row sequence. Row objects are new references on
 * every rebuild; memoization depends on this signature so only real content
 * or order changes re-layout.
 */
export function feedRowSignature(rows: FeedRow[]): string {
  return rows.map((row) => row.key).join('\n');
}
