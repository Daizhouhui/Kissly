import type { Href } from 'expo-router';
import { VIDEO_ID_PATTERN } from '@/src/app/deeplink/parseWatchDeepLink';

export const ROUTES = {
  feed: '/',
  podcast: '/podcast',
  learning: '/learning',
  me: '/me',
  player: '/player',
  watch: '/watch',
  channel: '/channel',
  subscriptions: '/subscriptions',
  addSubscription: '/add-subscription',
  youtubeAccount: '/youtube-account',
  favorites: '/favorites',
  history: '/history',
  vocabulary: '/vocabulary',
  learningStats: '/learning-stats',
  settings: {
    more: '/settings/more',
    language: '/settings/language',
    translation: '/settings/translation',
    voice: '/settings/voice',
    appearance: '/settings/appearance',
    subtitle: '/settings/subtitle',
    playback: '/settings/playback',
    webdav: '/settings/webdav',
    cache: '/settings/cache',
    export: '/settings/export',
    about: '/settings/about',
    selfCheck: '/settings/self-check',
    studyPlan: '/settings/study-plan',
    search: '/settings/search',
  },
} as const;

export type SettingsRouteKey = keyof typeof ROUTES.settings;

export type PlayerRouteParams = {
  videoId: string;
  title?: string;
  author?: string;
  startAt?: string;
  poster?: string;
};

export type ChannelRouteParams = {
  channelId: string;
  title?: string;
  avatar?: string;
  handle?: string;
  subscribers?: string;
  videos?: string;
};

export type FavoritesTab = 'video' | 'sentence';

function firstString(value: unknown): string {
  if (Array.isArray(value)) return firstString(value[0]);
  return typeof value === 'string' ? value.trim() : '';
}

export function parsePlayerParams(raw: Record<string, unknown>): PlayerRouteParams | null {
  const videoId = firstString(raw.videoId);
  if (!VIDEO_ID_PATTERN.test(videoId)) return null;
  const title = firstString(raw.title);
  const author = firstString(raw.author);
  const poster = firstString(raw.poster);
  const startRaw = firstString(raw.startAt);
  const startAt = /^\d+(?:\.\d+)?$/.test(startRaw) ? startRaw : '';
  return {
    videoId,
    ...(title ? { title } : {}),
    ...(author ? { author } : {}),
    ...(poster ? { poster } : {}),
    ...(startAt ? { startAt } : {}),
  };
}

export function parseChannelParams(raw: Record<string, unknown>): ChannelRouteParams | null {
  const channelId = firstString(raw.channelId);
  if (!channelId) return null;
  const title = firstString(raw.title);
  const avatar = firstString(raw.avatar);
  const handle = firstString(raw.handle);
  const subscribers = firstString(raw.subscribers);
  const videos = firstString(raw.videos);
  return {
    channelId,
    ...(title ? { title } : {}),
    ...(avatar ? { avatar } : {}),
    ...(handle ? { handle } : {}),
    ...(subscribers ? { subscribers } : {}),
    ...(videos ? { videos } : {}),
  };
}

export function parseFavoritesTab(raw: unknown): FavoritesTab {
  return firstString(raw) === 'sentence' ? 'sentence' : 'video';
}

export function playerHref(params: PlayerRouteParams): string {
  const query = new URLSearchParams({ videoId: params.videoId });
  if (params.title) query.set('title', params.title);
  if (params.author) query.set('author', params.author);
  if (params.startAt) query.set('startAt', params.startAt);
  if (params.poster) query.set('poster', params.poster);
  return `${ROUTES.player}?${query.toString()}`;
}

export function channelHref(params: ChannelRouteParams): string {
  const query = new URLSearchParams({ channelId: params.channelId });
  if (params.title) query.set('title', params.title);
  if (params.avatar) query.set('avatar', params.avatar);
  if (params.handle) query.set('handle', params.handle);
  if (params.subscribers) query.set('subscribers', params.subscribers);
  if (params.videos) query.set('videos', params.videos);
  return `${ROUTES.channel}?${query.toString()}`;
}

export function addSubscriptionHref(q?: string): string {
  const query = q?.trim();
  return query
    ? `${ROUTES.addSubscription}?q=${encodeURIComponent(query)}`
    : ROUTES.addSubscription;
}

export function favoritesHref(tab?: FavoritesTab): string {
  return tab === 'sentence' ? `${ROUTES.favorites}?tab=sentence` : ROUTES.favorites;
}

export function settingsHref(key: SettingsRouteKey): string {
  return ROUTES.settings[key];
}

export function asHref(value: string): Href {
  return value as Href;
}
