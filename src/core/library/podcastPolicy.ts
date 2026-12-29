import { i18n } from '../foundation/i18n';
import type { HistoryItem, PodcastChannelOption } from './types';

/** Podcast tab: continue listening and channel filter pure logic. */

export const PODCAST_MIN_DURATION_SECONDS = 12 * 60;

export function isPodcastEpisode(item: { isShort?: boolean; duration?: number }): boolean {
  return !item.isShort && (item.duration ?? 0) >= PODCAST_MIN_DURATION_SECONDS;
}

export function continueListeningList(history: HistoryItem[]): HistoryItem[] {
  return history
    .filter((item) => {
      const duration = item.duration ?? 0;
      if (duration < PODCAST_MIN_DURATION_SECONDS) return false;
      const resumeAt = item.resumeAt ?? 0;
      return resumeAt > 5 && resumeAt < duration - 15;
    })
    .sort((a, b) => (b.lastWatchedAt ?? b.savedAt) - (a.lastWatchedAt ?? a.savedAt))
    .slice(0, 3);
}

export function podcastChannelOptions(
  items: Array<{ channelId?: string; channelTitle?: string }>,
): PodcastChannelOption[] {
  const map = new Map<string, string>();
  for (const item of items) {
    const id = item.channelId || item.channelTitle || '';
    if (!id) continue;
    if (!map.has(id)) map.set(id, item.channelTitle || i18n.t('library.unknownChannel'));
  }
  return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
}

export function filterPodcastByChannel<T extends { channelId?: string; channelTitle?: string }>(
  items: T[],
  channelId: string | null,
): T[] {
  if (!channelId) return items;
  return items.filter((item) => (item.channelId || item.channelTitle || '') === channelId);
}
