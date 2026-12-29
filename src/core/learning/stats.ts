import { i18n, type TranslationKey } from '../foundation/i18n';
import type { HistoryItem, SentenceFavorite, WordEntry } from './types';

/** Learning statistics: streak, today/week vocabulary and sentences, weekly watch time. */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_LABEL_KEYS: readonly TranslationKey[] = [
  'stats.weekday0',
  'stats.weekday1',
  'stats.weekday2',
  'stats.weekday3',
  'stats.weekday4',
  'stats.weekday5',
  'stats.weekday6',
];

export type LearningStats = {
  streakDays: number;
  todayWords: number;
  todaySentences: number;
  weeklyWords: number;
  weeklySentences: number;
  weeklyWatchSeconds: number;
  totalWords: number;
  totalSentences: number;
  daily: Array<{ dayKey: string; weekday: number; label: string; count: number }>;
};

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function dayKeyOf(timestamp: number): string {
  const date = new Date(timestamp);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeLearningStats(input: {
  history: HistoryItem[];
  vocabulary: WordEntry[];
  sentenceFavorites: SentenceFavorite[];
  now?: number;
}): LearningStats {
  const now = input.now ?? Date.now();
  const todayStart = startOfDay(now);
  const weekStart = todayStart - 6 * DAY_MS;
  const activeDays = new Set<string>();

  const dailyCounts = new Map<string, number>();
  const bumpDaily = (timestamp: number): void => {
    const key = dayKeyOf(timestamp || now);
    dailyCounts.set(key, (dailyCounts.get(key) ?? 0) + 1);
  };

  let todayWords = 0;
  let weeklyWords = 0;
  for (const word of input.vocabulary) {
    const at = word.createdAt || 0;
    activeDays.add(dayKeyOf(at || now));
    bumpDaily(at);
    if (at >= todayStart && at <= now) todayWords += 1;
    if (at >= weekStart && at <= now) weeklyWords += 1;
  }

  let todaySentences = 0;
  let weeklySentences = 0;
  for (const sentence of input.sentenceFavorites) {
    const at = sentence.savedAt || 0;
    activeDays.add(dayKeyOf(at || now));
    bumpDaily(at);
    if (at >= todayStart && at <= now) todaySentences += 1;
    if (at >= weekStart && at <= now) weeklySentences += 1;
  }

  let weeklyWatchMs = 0;
  for (const item of input.history) {
    const at = item.lastWatchedAt || item.savedAt || 0;
    activeDays.add(dayKeyOf(at || now));
    if (at < weekStart || at > now) continue;
    const span = Math.max(0, at - (item.savedAt || at));
    const cap = (item.duration ?? 0) > 0 ? item.duration! * 1000 : 30 * 60 * 1000;
    weeklyWatchMs += Math.min(span, cap);
  }

  let streakDays = 0;
  let cursor = todayStart;
  // Keep the streak through yesterday when today has no activity yet.
  if (!activeDays.has(dayKeyOf(todayStart))) cursor -= DAY_MS;
  while (activeDays.has(dayKeyOf(cursor))) {
    streakDays += 1;
    cursor -= DAY_MS;
  }

  const daily: LearningStats['daily'] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = todayStart - offset * DAY_MS;
    const key = dayKeyOf(day);
    const count = dailyCounts.get(key) ?? 0;
    const weekday = new Date(day).getDay();
    daily.push({
      dayKey: key,
      weekday,
      label: i18n.t(WEEKDAY_LABEL_KEYS[weekday]),
      count,
    });
  }

  return {
    streakDays,
    todayWords,
    todaySentences,
    weeklyWords,
    weeklySentences,
    weeklyWatchSeconds: Math.round(weeklyWatchMs / 1000),
    totalWords: input.vocabulary.length,
    totalSentences: input.sentenceFavorites.length,
    daily,
  };
}
