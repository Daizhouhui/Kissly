import type { AppKey } from '@/src/app/i18n/i18nFacade';

export type Translate = (key: AppKey, vars?: Record<string, string | number>) => string;

const CATEGORY_KEYS: Record<string, AppKey> = {
  all: 'category.all',
  vlog: 'category.vlog',
  animation: 'category.animation',
  music: 'category.music',
  film: 'category.film',
  food: 'category.food',
  travel: 'category.travel',
  tech: 'category.tech',
  ai: 'category.ai',
  science: 'category.science',
  education: 'category.education',
  psychology: 'category.psychology',
  career: 'category.career',
  art: 'category.art',
  history: 'category.history',
  sports: 'category.sports',
  health: 'category.health',
  news: 'category.news',
  interview: 'category.interview',
  speech: 'category.speech',
  entertainment: 'category.entertainment',
  gaming: 'category.gaming',
};

export function categoryLabel(id: string, fallback: string, t: Translate): string {
  const key = CATEGORY_KEYS[id];
  return key ? t(key) : fallback;
}

export function relativeTime(timestamp: number, t: Translate, now = Date.now()): string {
  if (!timestamp || timestamp <= 0) return '';
  const diff = Math.max(0, now - timestamp);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return t('common.justNow');
  if (diff < hour) return t('common.minutesAgo', { count: Math.floor(diff / minute) });
  if (diff < day) return t('common.hoursAgo', { count: Math.floor(diff / hour) });
  if (diff < 30 * day) return t('common.daysAgo', { count: Math.floor(diff / day) });
  if (diff < 365 * day) return t('common.monthsAgo', { count: Math.floor(diff / (30 * day)) });
  return t('common.yearsAgo', { count: Math.floor(diff / (365 * day)) });
}

export function relativeFutureTime(timestamp: number, t: Translate, now = Date.now()): string {
  if (!timestamp || timestamp <= 0) return '';
  const diff = Math.max(0, timestamp - now);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return t('common.justNow');
  if (diff < hour) return t('common.inMinutes', { count: Math.ceil(diff / minute) });
  if (diff < day) {
    const hours = Math.max(1, Math.round(diff / hour));
    if (hours >= 24) return t('common.inDays', { count: 1 });
    return t('common.inHours', { count: hours });
  }
  return t('common.inDays', { count: Math.ceil(diff / day) });
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0 ? `${hours}:${pad2(minutes)}:${pad2(secs)}` : `${minutes}:${pad2(secs)}`;
}

export function formatBytes(bytes: number): string {
  const value = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(timestamp: number, lang: string): string {
  try {
    return new Date(timestamp).toLocaleString(lang, {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(timestamp).toISOString();
  }
}

export function formatPercent(fraction: number): number {
  if (!Number.isFinite(fraction)) return 0;
  return Math.max(0, Math.min(100, Math.round(fraction * 100)));
}
