/**
 * 首页视频流的数据层（纯函数）。
 *
 * 这里只做「原始 store 数据 → 视图需要的形状」的派生，不碰 React、不碰样式。
 * 目的：把 app/(tabs)/index.tsx 里混在一起的「取数 + 索引 + 排版分组」搬出来，
 * 让页面组件只负责画，数据侧可以单独复用和验证（观看中页、频道页都走同一套）。
 */

import { DiscoverLayout, HistoryItem, Subscription, VideoItem } from '../types';
import { inContinueWatching } from '../watchProgress';

/** 列表的一行：列表/大图布局一行一张，网格布局一行两张。 */
export type FeedRow = { key: string; items: VideoItem[] };

export type FeedFilter = 'all' | 'watching';

const FALLBACK_THUMBNAIL = (videoId: string) =>
  `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

/** 历史记录按 videoId 建索引，命中即「这条看过，点开要续播」。 */
export function indexHistoryById(
  history: HistoryItem[]
): Map<string, HistoryItem> {
  const map = new Map<string, HistoryItem>();
  for (const entry of history) map.set(entry.videoId, entry);
  return map;
}

/** 仍在观看中的历史条目（按 store 里的顺序，最新在看在前）。 */
export function selectWatchingEntries(history: HistoryItem[]): HistoryItem[] {
  return history.filter(inContinueWatching);
}

/** 视频池按 videoId 建索引，用于给历史条目补全时长/头像等完整信息。 */
export function indexVideoPool(items: VideoItem[]): Map<string, VideoItem> {
  const map = new Map<string, VideoItem>();
  for (const item of items) map.set(item.videoId, item);
  return map;
}

/** 订阅按标题建索引：历史记录只存作者名，靠标题回连频道。 */
export function indexSubscriptionsByTitle(
  subscriptions: Subscription[]
): Map<string, Subscription> {
  const map = new Map<string, Subscription>();
  for (const sub of subscriptions) map.set(sub.title, sub);
  return map;
}

/**
 * 「观看中」按历史记录出列表，不限定在订阅频道的视频池里；
 * 订阅过的频道仍用视频池里的完整信息补齐（时长、发布时间、头像）。
 */
export function buildWatchingItems(
  watching: HistoryItem[],
  pool: Map<string, VideoItem>,
  subsByTitle: Map<string, Subscription>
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
      thumbnail:
        entry.thumbnail || known?.thumbnail || FALLBACK_THUMBNAIL(entry.videoId),
      duration: entry.duration ?? known?.duration,
    };
  });
}

/** 当前页签要显示的视频序列。 */
export function selectVisibleItems(
  filter: FeedFilter,
  items: VideoItem[],
  watchingItems: VideoItem[]
): VideoItem[] {
  return filter === 'watching' ? watchingItems : items;
}

/**
 * 把可见序列切成行。始终是单列 FlatList：网格只是「一行两张」，
 * 这样在列表/网格/大图之间切换永远不会重建列表本身（及其头部）。
 */
export function buildFeedRows(
  visible: VideoItem[],
  layout: DiscoverLayout
): FeedRow[] {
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
 * 行序列的「身份签名」。行对象每次重建都是新引用，会让 FlatList 把所有可见行
 * 重渲染一遍；用签名做记忆化的依赖，只有真正换了内容（或换了顺序）才重排。
 */
export function feedRowSignature(rows: FeedRow[]): string {
  return rows.map((row) => row.key).join('\n');
}