import { tr } from '../i18n';
import {
  ChannelSearchResult,
  searchChannelsPage,
  sortChannelsBySubscribers,
} from './search';

export type ChannelFeedOptions = {
  /** 同一分类下的多组检索词，用来扩大候选池，而不是只看单次搜索的一小批结果。 */
  queries: string[];
  /** 任一命中即可（OR）。 */
  keywords?: string[];
  /** 每组至少命中一个词（AND 组内 OR），用于把结果限制在真正相关的垂类里。 */
  keywordGroups?: string[][];
  /** 过滤掉标题含非拉丁文字的频道，避免非目标语言频道混入推荐。 */
  excludeNonLatinTitle?: boolean;
  /** 低于该订阅数的频道不进入推荐榜，默认 1 万。 */
  minSubscribers?: number;
  /** 非英语分类的兜底：整页都没有命中关键词时，接受该页通过订阅数/文字校验的搜索结果。 */
  allowKeywordFallback?: boolean;
  hl?: string;
  gl?: string;
};

type QueryCursor = {
  query: string;
  continuation?: string;
  started: boolean;
  done: boolean;
};

export type ChannelFeed = {
  options: ChannelFeedOptions;
  cursors: QueryCursor[];
  pool: Map<string, ChannelSearchResult>;
  sorted: ChannelSearchResult[];
  roundRobin: number;
  exhausted: boolean;
};

const DEFAULT_MIN_SUBSCRIBERS = 10_000;

const NON_LATIN_RE =
  /[\u0400-\u04ff\u0590-\u05ff\u0600-\u06ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

function matchesHardFilters(channel: ChannelSearchResult, options: ChannelFeedOptions) {
  const minSubscribers = options.minSubscribers ?? DEFAULT_MIN_SUBSCRIBERS;
  if ((channel.subscriberCountValue ?? 0) < minSubscribers) return false;
  if (options.excludeNonLatinTitle && NON_LATIN_RE.test(channel.title)) return false;
  return true;
}

function matchesTextFilters(channel: ChannelSearchResult, options: ChannelFeedOptions) {
  const text = `${channel.title} ${channel.handle ?? ''} ${channel.description ?? ''}`.toLowerCase();
  if (options.keywordGroups?.length) {
    for (const group of options.keywordGroups) {
      if (!group.some((keyword) => text.includes(keyword.toLowerCase()))) return false;
    }
  }
  if (options.keywords?.length) {
    if (!options.keywords.some((keyword) => text.includes(keyword.toLowerCase()))) {
      return false;
    }
  }
  return true;
}

export function createChannelFeed(options: ChannelFeedOptions): ChannelFeed {
  const uniqueQueries = Array.from(
    new Set(options.queries.map((query) => query.trim()).filter(Boolean))
  );
  return {
    options,
    cursors: uniqueQueries.map((query) => ({
      query,
      started: false,
      done: false,
    })),
    pool: new Map(),
    sorted: [],
    roundRobin: 0,
    exhausted: false,
  };
}

function acceptPage(feed: ChannelFeed, channels: ChannelSearchResult[]): number {
  let added = 0;
  const fallbackCandidates: ChannelSearchResult[] = [];
  for (const channel of channels) {
    if (feed.pool.has(channel.channelId)) continue;
    if (!matchesHardFilters(channel, feed.options)) continue;
    if (matchesTextFilters(channel, feed.options)) {
      feed.pool.set(channel.channelId, channel);
      added += 1;
    } else if (feed.options.allowKeywordFallback) {
      fallbackCandidates.push(channel);
    }
  }
  if (added === 0 && fallbackCandidates.length) {
    for (const channel of fallbackCandidates) {
      if (feed.pool.has(channel.channelId)) continue;
      feed.pool.set(channel.channelId, channel);
      added += 1;
    }
  }
  if (added > 0) {
    feed.sorted = sortChannelsBySubscribers(Array.from(feed.pool.values()));
  }
  return added;
}

async function fetchCursorPage(
  feed: ChannelFeed,
  cursor: QueryCursor,
  initial: boolean
): Promise<number> {
  const continuation = initial ? undefined : cursor.continuation;
  try {
    const page = await searchChannelsPage(cursor.query, continuation, {
      hl: feed.options.hl,
      gl: feed.options.gl,
    });
    cursor.started = true;
    const added = acceptPage(feed, page.channels);
    if (
      page.continuation &&
      page.continuation !== continuation &&
      page.channels.length > 0
    ) {
      cursor.continuation = page.continuation;
      cursor.done = false;
    } else {
      cursor.continuation = undefined;
      cursor.done = true;
    }
    return added;
  } catch (error) {
    if (initial) cursor.started = false;
    throw error;
  }
}

function hasRemaining(feed: ChannelFeed): boolean {
  return feed.cursors.some((cursor) =>
    cursor.done ? false : cursor.started ? Boolean(cursor.continuation) : true
  );
}

function pickActiveCursor(feed: ChannelFeed): QueryCursor | null {
  const total = feed.cursors.length;
  if (!total) return null;
  for (let step = 0; step < total; step += 1) {
    const index = (feed.roundRobin + step) % total;
    const cursor = feed.cursors[index];
    if (cursor.started && !cursor.done && cursor.continuation) {
      feed.roundRobin = (index + 1) % total;
      return cursor;
    }
  }
  return null;
}

/** 首次加载：并发拉取每个分类的全部检索词第一页，合并去重后统一按订阅数排序。 */
export async function loadInitialChannelFeed(
  feed: ChannelFeed
): Promise<ChannelSearchResult[]> {
  if (!feed.cursors.length) {
    feed.exhausted = true;
    return [];
  }
  const settled = await Promise.allSettled(
    feed.cursors.map((cursor) => fetchCursorPage(feed, cursor, true))
  );
  if (settled.every((item) => item.status === 'rejected')) {
    const first = settled[0];
    if (first && first.status === 'rejected') throw first.reason;
    throw new Error(tr('频道搜索失败'));
  }
  feed.exhausted = !hasRemaining(feed);
  return feed.sorted;
}

/**
 * 继续加载：按检索词轮流翻页（使用 continuation），新增频道继续参与全局排序。
 * 当某一页结果全是重复频道或被过滤时，会继续尝试下一个检索词，直到拿到新频道或真正耗尽。
 */
export async function loadMoreChannelFeed(
  feed: ChannelFeed
): Promise<{ added: number; exhausted: boolean }> {
  if (feed.exhausted) return { added: 0, exhausted: true };
  let attempts = 0;
  const maxAttempts = Math.max(2, feed.cursors.length * 2);
  while (attempts < maxAttempts) {
    let cursor = pickActiveCursor(feed);
    let initial = false;
    if (!cursor) {
      const next = feed.cursors.find((item) => !item.started && !item.done);
      if (!next) {
        feed.exhausted = !hasRemaining(feed);
        return { added: 0, exhausted: feed.exhausted };
      }
      cursor = next;
      initial = true;
    }
    attempts += 1;
    try {
      const added = await fetchCursorPage(feed, cursor, initial);
      if (added > 0) {
        return { added, exhausted: !hasRemaining(feed) };
      }
    } catch {
      // 单条检索词请求失败时保留它原有的 continuation，下次滚动可以重试。
    }
    if (!hasRemaining(feed)) {
      feed.exhausted = true;
      return { added: 0, exhausted: true };
    }
  }
  feed.exhausted = !hasRemaining(feed);
  return { added: 0, exhausted: feed.exhausted };
}