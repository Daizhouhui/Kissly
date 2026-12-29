/**
 * AsyncStorage cache families that are safe to delete together. User data
 * (settings, history, favorites, subscriptions) uses different keys and is
 * deliberately excluded.
 */
import type { TranslationKey } from '../foundation/i18n';

export const CACHE_CATEGORIES: ReadonlyArray<{
  id: string;
  labelKey: TranslationKey;
  prefixes: readonly string[];
}> = [
  { id: 'captions', labelKey: 'cache.cat.captions', prefixes: ['captions:', 'cues:'] },
  { id: 'ai-seg', labelKey: 'cache.cat.ai-seg', prefixes: ['ai-seg:'] },
  { id: 'feed', labelKey: 'cache.cat.feed', prefixes: ['feed:', 'channel:first:'] },
  { id: 'title-cache', labelKey: 'cache.cat.title-cache', prefixes: ['title-cache'] },
  { id: 'video-meta', labelKey: 'cache.cat.video-meta', prefixes: ['video-meta:'] },
  { id: 'words', labelKey: 'cache.cat.words', prefixes: ['words:v1:', 'word-ai:v1:'] },
];

/** Single source: global cache prefixes derived from the category table. */
export const GLOBAL_CACHE_PREFIXES: readonly string[] = CACHE_CATEGORIES.flatMap(
  (category) => category.prefixes,
);
