import type {
  FeedFooterState,
  FeedPaginationProgress,
  TitleTranslationMode,
  TitleTranslationState,
} from './types';

function normalizeTitleTranslationMode(value: string): TitleTranslationMode {
  if (value === 'translation') return 'translation';
  if (value === 'none') return 'none';
  return 'bilingual';
}

/**
 * Single derivation point for title translation: both the master switch and
 * the display mode must be on for translation to take effect.
 */
export function resolveTitleTranslationState(settings: {
  translateTitles: boolean;
  titleTranslationMode: string;
}): TitleTranslationState {
  const mode = normalizeTitleTranslationMode(settings.titleTranslationMode);
  const effective = settings.translateTitles === true && mode !== 'none';
  const labelKey = !effective ? '不翻译' : mode === 'bilingual' ? '双语对照' : '仅显示译文';
  return { effective, mode, labelKey };
}

export function shouldTranslateTitles(settings: {
  translateTitles: boolean;
  titleTranslationMode: string;
}): boolean {
  return resolveTitleTranslationState(settings).effective;
}

/** A channel is exhausted only when innertube answered without a next page.
 * RSS is a timeout fallback, so it must stay retryable. */
export function isChannelExhausted(source: string | undefined, continuation?: string): boolean {
  return source === 'rss' ? false : !continuation;
}

/** Whether the home feed can still reveal another page. A full pool must not
 * hide its own unshown items just because it reached the cache cap. */
export function hasMoreFeed({
  visibleCount,
  poolLength,
  poolLimit,
  hasLiveChannel,
}: {
  visibleCount: number;
  poolLength: number;
  poolLimit: number;
  hasLiveChannel: boolean;
}): boolean {
  if (visibleCount < poolLength) return true;
  if (poolLength >= poolLimit) return false;
  return hasLiveChannel;
}

/** Stop automatic "fill the screen" pagination when another request cannot
 * make progress. A manual refresh starts a new pagination cycle. */
export function shouldStopAutoPagination({
  attempts,
  failures,
  grew,
  anyLive,
}: FeedPaginationProgress): boolean {
  if (!anyLive) return true;
  return !grew && attempts > 0 && failures > 0;
}

/**
 * List footer has exactly three states, centralized so home, podcast and
 * watching lists never disagree:
 * - `page-failed`: every channel on this page failed; keep existing items.
 * - `loading-more`: more pages exist; only prompt to scroll up.
 * - `end`: reached the end.
 */
export function feedFooterState(input: {
  /** "Watching" comes from history and is always at the end. */
  watching: boolean;
  moreIssue: boolean;
  hasMore: boolean;
}): FeedFooterState {
  if (input.watching) return 'end';
  if (input.moreIssue) return 'page-failed';
  return input.hasMore ? 'loading-more' : 'end';
}
