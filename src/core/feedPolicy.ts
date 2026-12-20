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

function normalizeTitleTranslationMode(value: string): TitleTranslationMode {
  if (value === 'translation') return 'translation';
  if (value === 'none') return 'none';
  // 旧存档里的 'auto' 或未知值沿用旧逻辑：只要不是 'none' 就按生效处理。
  return 'bilingual';
}

/**
 * 标题翻译的唯一派生入口：总开关与显示模式任一关闭都不生效，
 * 界面展示与有效行为都以这里为准。
 */
export function resolveTitleTranslationState(settings: {
  translateTitles: boolean;
  titleTranslationMode: string;
}): TitleTranslationState {
  const mode = normalizeTitleTranslationMode(settings.titleTranslationMode);
  const effective = settings.translateTitles === true && mode !== 'none';
  const labelKey = !effective
    ? '不翻译'
    : mode === 'bilingual'
      ? '双语对照'
      : '仅显示译文';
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
export function isChannelExhausted(
  source: string | undefined,
  continuation?: string
): boolean {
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
