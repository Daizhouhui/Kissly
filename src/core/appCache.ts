import { GLOBAL_CACHE_PREFIXES } from './cacheKeys';
import { resetMemoryCaches } from './memoryCaches';
import { removeKeysByPrefixes } from './storage';

/**
 * Delete only disposable caches. Settings, history, favorites, subscriptions,
 * WebDAV credentials and API keys are intentionally untouched.
 */
export async function clearGlobalCaches(): Promise<number> {
  const removed = await removeKeysByPrefixes([...GLOBAL_CACHE_PREFIXES]);
  await resetMemoryCaches();
  return removed;
}
