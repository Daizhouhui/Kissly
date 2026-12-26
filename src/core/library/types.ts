import type { AppError, Result } from '../foundation/result';
import type { FavoriteItem, HistoryItem } from '../learning';

/**
 * Data shapes of the library module.
 *
 * `Subscription`, `VideoItem` and `HistoryItem` mirror the legacy
 * `src/core/types.ts` shapes field-for-field. `VideoSummaryLike` /
 * `ChannelSummaryLike` / `ChannelSourceLike` are structural subsets of the
 * youtube-data `VideoSummary` / `ChannelSummary` / `ChannelSource` contracts
 * (youtube-data is built in a parallel branch; library depends on its types
 * only). `TitleTranslator` is the translation facade shape library calls.
 */

export type Subscription = {
  channelId: string;
  title: string;
  handle?: string;
  avatar?: string;
  group?: string;
  subscriberCount?: string;
  videoCount?: string;
  addedAt: number;
  /** Display order. Lower values come first; kept in sync across devices. */
  order?: number;
};

export type VideoItem = {
  videoId: string;
  title: string;
  translatedTitle?: string;
  channelId: string;
  channelTitle: string;
  channelAvatar?: string;
  published: number;
  thumbnail: string;
  duration?: number;
  viewCount?: number;
  isShort?: boolean;
};

/** Structural subset of the youtube-data `VideoSummary`. */
export type VideoSummaryLike = {
  videoId: string;
  title: string;
  channelId: string;
  channelTitle: string;
  published: number;
  thumbnail: string;
  isShort?: boolean;
  /** Optional enrichments: present when the source can provide them. */
  channelAvatar?: string;
  duration?: number;
  viewCount?: number;
};

/** Structural subset of the youtube-data `ChannelSummary`. */
export type ChannelSummaryLike = {
  channelId: string;
  title: string;
  author: string;
};

/** Structural subset of the youtube-data `ChannelSource`. */
export type ChannelSourceLike = {
  getChannel(channelId: string): Promise<Result<ChannelSummaryLike>>;
  listVideos(
    channelId: string,
    options?: { limit?: number; force?: boolean },
  ): Promise<Result<VideoSummaryLike[]>>;
  listFeed(
    channelIds: string[],
    options?: { limit?: number; force?: boolean },
  ): Promise<Result<VideoSummaryLike[]>>;
};

export type FeedLayout = 'list' | 'grid' | 'large';

export type FeedFilter = 'all' | 'watching';

export type FeedRow = { key: string; items: VideoItem[] };

export type FeedFooterState = 'page-failed' | 'loading-more' | 'end';

export type FeedPaginationProgress = {
  attempts: number;
  failures: number;
  grew: boolean;
  anyLive: boolean;
};

export type TitleTranslationMode = 'none' | 'bilingual' | 'translation';

export type TitleTranslationState = {
  effective: boolean;
  mode: TitleTranslationMode;
  labelKey: '不翻译' | '双语对照' | '仅显示译文';
};

export type PodcastChannelOption = {
  id: string;
  title: string;
};

export type FeedCacheEntry = {
  updatedAt: number;
  items: VideoItem[];
};

export type ChannelFeedCacheEntry = {
  updatedAt: number;
  items: VideoItem[];
  exhausted?: boolean;
};

export type HomeFeedResult = {
  /** Visible items (first batch or everything revealed so far). */
  items: VideoItem[];
  /** Full home pool (≤ HOME_POOL_LIMIT). */
  pool: VideoItem[];
  visibleCount: number;
  hasMore: boolean;
  footer: FeedFooterState;
  fromCache: boolean;
  updatedAt: number;
};

export type ChannelFeedResult = {
  /** Current display batch (≤ CHANNEL_BATCH_SIZE). */
  items: VideoItem[];
  /** Remaining buffered items not shown yet. */
  buffer: VideoItem[];
  exhausted: boolean;
  fromCache: boolean;
  updatedAt: number;
};

export type FeedRepositoryState = {
  status: 'idle' | 'loading' | 'error' | 'ready';
  error?: AppError;
  updatedAt: number;
  poolSize: number;
};

/** Translation facade shape used by title translation orchestration. */
export type TitleTranslator = {
  translate(
    texts: string[],
    options: { sourceLang: string; targetLang: string; signal?: AbortSignal },
  ): Promise<Result<string[]>>;
};

export type TitleTranslationSettings = {
  translateTitles: boolean;
  titleTranslationMode: string;
  provider: string;
  sourceLang: string;
  targetLang: string;
  deepseekModel: string;
  deepseekThinking?: boolean;
  siliconflowModel: string;
  openrouterModel: string;
  openaiProfiles?: Array<{ id: string; name: string; baseUrl: string; model: string }>;
  openaiProfileId?: string;
  autoFreeOrder?: string[];
  autoPaidOrder?: string[];
};

export type { FavoriteItem, HistoryItem };
