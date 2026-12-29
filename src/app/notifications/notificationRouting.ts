import { parseWatchDeepLink } from '@/src/app/deeplink/parseWatchDeepLink';
import {
  favoritesHref,
  parseFavoritesTab,
  parsePlayerParams,
  playerHref,
  ROUTES,
} from '@/src/app/nav/routes';
import { DAILY_REMINDER_ID } from './notificationIds';

export type NotificationResponseLike = {
  actionIdentifier?: string;
  notification?: {
    date?: number;
    request?: {
      identifier?: string;
      content?: {
        data?: unknown;
      };
    };
  };
};

const SAFE_TARGET_PATHS = new Set<string>([
  ROUTES.feed,
  ROUTES.podcast,
  ROUTES.learning,
  ROUTES.me,
  ROUTES.subscriptions,
  ROUTES.addSubscription,
  ROUTES.youtubeAccount,
  ROUTES.history,
  ROUTES.vocabulary,
  ROUTES.learningStats,
  ...Object.values(ROUTES.settings),
]);

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function firstString(value: unknown): string {
  if (Array.isArray(value)) return firstString(value[0]);
  return typeof value === 'string' ? value.trim() : '';
}

function paramsToRecord(params: URLSearchParams): Record<string, string> {
  const result: Record<string, string> = {};
  params.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

function normalizePathname(pathname: string): string {
  const stripped = pathname.replace(/\/+$/, '');
  return stripped || '/';
}

function parsePathTarget(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return null;
  const queryIndex = trimmed.indexOf('?');
  const rawPath = queryIndex >= 0 ? trimmed.slice(0, queryIndex) : trimmed;
  const query = queryIndex >= 0 ? trimmed.slice(queryIndex + 1) : '';
  const path = normalizePathname(rawPath);
  const params = new URLSearchParams(query);

  if (path === ROUTES.watch) {
    const watch = parseWatchDeepLink({
      v: params.get('v') ?? undefined,
      videoId: params.get('videoId') ?? undefined,
      title: params.get('title') ?? undefined,
      startAt: params.get('startAt') ?? undefined,
    });
    if (!watch) return null;
    const parsed = parsePlayerParams({ ...watch });
    return parsed ? playerHref(parsed) : null;
  }

  if (path === ROUTES.player) {
    const parsed = parsePlayerParams(paramsToRecord(params));
    return parsed ? playerHref(parsed) : null;
  }

  if (path === ROUTES.favorites) {
    return params.has('tab')
      ? favoritesHref(parseFavoritesTab(params.get('tab')))
      : ROUTES.favorites;
  }

  if (SAFE_TARGET_PATHS.has(path)) return path;
  return null;
}

function parseTargetValue(raw: unknown): string | null {
  const value = firstString(raw);
  if (!value) return null;
  if (value.startsWith('kissly://')) {
    const rest = value.slice('kissly://'.length).replace(/^\/+/, '');
    if (!rest) return null;
    return parsePathTarget(`/${rest}`);
  }
  if (value.startsWith('/')) return parsePathTarget(value);
  return null;
}

function resolveExplicitTarget(data: Record<string, unknown>): string | null {
  const candidates = [data.url, data.target, data.route, data.href];
  for (const candidate of candidates) {
    const target = parseTargetValue(candidate);
    if (target) return target;
  }

  const video = parseWatchDeepLink(data);
  if (video) {
    const parsed = parsePlayerParams({ ...data, ...video });
    if (parsed) return playerHref(parsed);
  }
  return null;
}

export function resolveNotificationHref(
  response: NotificationResponseLike | null | undefined,
): string | null {
  if (!response) return null;
  const request = response.notification?.request;
  const data = asRecord(request?.content?.data);
  const explicitTarget = resolveExplicitTarget(data);
  if (explicitTarget) return explicitTarget;

  const identifier = firstString(request?.identifier);
  if (identifier === DAILY_REMINDER_ID) return ROUTES.learning;
  return ROUTES.feed;
}

export function notificationResponseKey(
  response: NotificationResponseLike | null | undefined,
): string {
  if (!response) return '';
  const request = response.notification?.request;
  const identifier = firstString(request?.identifier);
  const date = response.notification?.date;
  const action = firstString(response.actionIdentifier);
  const datePart = typeof date === 'number' && Number.isFinite(date) ? String(date) : '';
  return `${action}:${identifier}:${datePart}`;
}
