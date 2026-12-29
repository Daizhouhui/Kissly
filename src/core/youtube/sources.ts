import { AppError, err, ok, toAppError, type Result } from '../foundation/result';
import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type {
  CaptionProvider,
  ChannelSource,
  ChannelSummary,
  FetchCuesOptions,
  ListVideosOptions,
  RawCue,
  Track,
  VideoMeta,
  VideoSource,
  VideoSummary,
} from './types';
import { CaptionProviderError } from './types';
import { InnertubeClient } from './client';
import { createCaptionProvider, type CaptionProviderExtended } from './captionProvider';
import { filterShorts, parseChannelRss } from './rssParse';
import { createBoundedTtlCache } from './boundedCache';

export const RSS_FEED_TTL_MS = 10 * 60 * 1000;
export const RSS_REQUEST_TIMEOUT_MS = 15000;

export type VideoSourceDeps = {
  client: InnertubeClient;
  captionProvider?: CaptionProviderExtended;
  fastTimeoutMs?: number;
  slowTimeoutMs?: number;
};

export type VideoSourceExtended = VideoSource & {
  readonly client: InnertubeClient;
  readonly provider: CaptionProviderExtended;
};

export function createVideoSource(deps: VideoSourceDeps): VideoSourceExtended {
  const provider =
    deps.captionProvider ??
    createCaptionProvider({
      client: deps.client,
      fastTimeoutMs: deps.fastTimeoutMs,
      slowTimeoutMs: deps.slowTimeoutMs,
    });

  const getVideo = (videoId: string): Promise<Result<VideoMeta, AppError>> =>
    deps.client.getVideoMeta(videoId);

  const getTracks = async (videoId: string): Promise<Result<Track[], AppError>> =>
    provider.listTracksResult(videoId);

  const fetchCues = (
    track: Track,
    options?: FetchCuesOptions,
  ): Promise<Result<RawCue[], AppError>> => provider.fetchCuesResult(track, options);

  const captionProvider: CaptionProvider = {
    listTracks: (videoId) => provider.listTracks(videoId),
    fetchCues: (track) => provider.fetchCues(track),
  };

  return {
    client: deps.client,
    provider,
    captionProvider,
    getVideo,
    getTracks,
    fetchCues,
  };
}

export type ChannelSourceDeps = {
  client: InnertubeClient;
  kv?: KeyValueStore;
  clock?: Clock;
  feedTtlMs?: number;
  requestTimeoutMs?: number;
};

type FeedCacheEntry = {
  at: number;
  channel: ChannelSummary;
  items: VideoSummary[];
};

const FEED_CACHE_PREFIX = 'yt-feed:v1:';
/**
 * Bounds the per-source RSS feed memory cache: one resident entry per tracked
 * channel. 100 entries covers a typical subscription list; expired entries
 * are pruned on access/insert and the LRU tail is evicted at the ceiling.
 */
const FEED_MEMORY_MAX_ENTRIES = 100;

function feedCacheKey(channelId: string): string {
  return `${FEED_CACHE_PREFIX}${channelId}`;
}

function asFeedCacheEntry(value: unknown): FeedCacheEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Partial<FeedCacheEntry>;
  if (
    typeof candidate.at !== 'number' ||
    !Array.isArray(candidate.items) ||
    typeof candidate.channel !== 'object' ||
    candidate.channel === null
  ) {
    return null;
  }
  return candidate as FeedCacheEntry;
}

export function createChannelSource(deps: ChannelSourceDeps): ChannelSource {
  const { client } = deps;
  const clock = deps.clock ?? systemClock;
  const ttl = deps.feedTtlMs ?? RSS_FEED_TTL_MS;
  const timeoutMs = deps.requestTimeoutMs ?? RSS_REQUEST_TIMEOUT_MS;
  const memory = createBoundedTtlCache<FeedCacheEntry>({
    maxEntries: FEED_MEMORY_MAX_ENTRIES,
    ttlMs: ttl,
    clock,
  });

  const loadFeed = async (
    channelId: string,
    force: boolean,
  ): Promise<Result<FeedCacheEntry, AppError>> => {
    const id = String(channelId ?? '').trim();
    if (!id) {
      return err(AppError.parse('channelId is required', { code: 'invalid_channel_id' }));
    }
    const now = clock.now();
    const cached = memory.get(id);
    if (!force && cached) return ok(cached);
    if (!force && deps.kv) {
      const stored = asFeedCacheEntry(await deps.kv.get(feedCacheKey(id)));
      if (stored && now - stored.at < ttl) {
        memory.set(id, stored);
        return ok(stored);
      }
    }
    const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(id)}`;
    const response = await client.fetchText(url, {
      timeoutMs,
      headers: { Accept: 'application/xml,text/xml,*/*' },
    });
    if (!response.ok) return response;
    if (response.value.status !== 200) {
      return err(
        AppError.network('channel RSS request failed', {
          code: 'rss_http_status',
          details: { status: response.value.status },
        }),
      );
    }
    const parsed = parseChannelRss(response.value.text, id);
    if (!parsed.ok) return parsed;
    const entry: FeedCacheEntry = {
      at: clock.now(),
      channel: {
        channelId: parsed.value.channel.channelId || id,
        title: parsed.value.channel.title,
        author: parsed.value.channel.author,
      },
      items: parsed.value.items,
    };
    memory.set(id, entry);
    if (deps.kv) {
      // RSS cache persistence is best effort: a storage write failure must not
      // turn a successful network feed load into an error.
      try {
        await deps.kv.set(feedCacheKey(id), entry);
      } catch {
        // Ignore cache write failures; the in-memory entry is still valid.
      }
    }
    return ok(entry);
  };

  const getChannel = async (channelId: string): Promise<Result<ChannelSummary, AppError>> => {
    const feed = await loadFeed(channelId, false);
    if (!feed.ok) return feed;
    return ok(feed.value.channel);
  };

  const listVideos = async (
    channelId: string,
    options: ListVideosOptions = {},
  ): Promise<Result<VideoSummary[], AppError>> => {
    const feed = await loadFeed(channelId, options.force ?? false);
    if (!feed.ok) return feed;
    const videos = filterShorts(feed.value.items);
    const limit = options.limit;
    return ok(typeof limit === 'number' && limit >= 0 ? videos.slice(0, limit) : videos);
  };

  const listFeed = async (
    channelIds: string[],
    options: ListVideosOptions = {},
  ): Promise<Result<VideoSummary[], AppError>> => {
    const ids = Array.from(new Set(channelIds.map((id) => id.trim()).filter(Boolean)));
    if (!ids.length) return ok([]);
    const settled = await Promise.allSettled(ids.map((id) => listVideos(id, options)));
    const merged: VideoSummary[] = [];
    const errors: AppError[] = [];
    for (const result of settled) {
      if (result.status === 'rejected') {
        errors.push(toAppError(result.reason, 'network'));
        continue;
      }
      if (!result.value.ok) {
        errors.push(result.value.error);
        continue;
      }
      merged.push(...result.value.value);
    }
    if (!merged.length && errors.length) return err(errors[0]);
    const seen = new Set<string>();
    const unique = merged
      .filter((item) => {
        if (seen.has(item.videoId)) return false;
        seen.add(item.videoId);
        return true;
      })
      .sort((a, b) => b.published - a.published);
    const limit = options.limit;
    return ok(typeof limit === 'number' && limit >= 0 ? unique.slice(0, limit) : unique);
  };

  return { getChannel, listVideos, listFeed };
}

export function raiseProviderError(error: AppError): never {
  throw new CaptionProviderError(error);
}
