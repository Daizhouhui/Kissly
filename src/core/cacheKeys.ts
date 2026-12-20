/**
 * AsyncStorage cache families that are safe to delete together. User data
 * (settings, history, favorites, subscriptions) uses different keys and is
 * deliberately excluded.
 */
/** F-04：缓存管理面板的分类（不含历史、收藏、生词本、设置、密钥）。 */
export const CACHE_CATEGORIES = [
  { id: 'captions', label: '字幕与翻译', prefixes: ['captions:', 'cues:'] },
  { id: 'ai-seg', label: 'AI 断句', prefixes: ['ai-seg:'] },
  {
    id: 'feed',
    label: '首页与订阅流',
    prefixes: ['feed:', 'channel:first:'],
  },
  { id: 'title-cache', label: '标题翻译', prefixes: ['title-cache'] },
  { id: 'video-meta', label: '视频信息', prefixes: ['video-meta:'] },
  { id: 'words', label: '查词缓存', prefixes: ['words:v1:', 'word-ai:v1:'] },
] as const;

/** 单一来源：全局缓存前缀由分类表派生，避免两张表漂移。 */
export const GLOBAL_CACHE_PREFIXES: readonly string[] =
  CACHE_CATEGORIES.flatMap((category) => category.prefixes);
