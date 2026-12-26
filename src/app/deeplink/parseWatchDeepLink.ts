export type WatchDeepLinkParams = {
  videoId: string;
  title?: string;
  startAt?: string;
};

export const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{6,32}$/;

function firstString(value: unknown): string {
  if (Array.isArray(value)) return firstString(value[0]);
  return typeof value === 'string' ? value.trim() : '';
}

export function parseWatchDeepLink(input: {
  v?: unknown;
  videoId?: unknown;
  title?: unknown;
  startAt?: unknown;
}): WatchDeepLinkParams | null {
  const videoId = firstString(input.v) || firstString(input.videoId);
  if (!VIDEO_ID_PATTERN.test(videoId)) return null;
  const title = firstString(input.title);
  const startAt = firstString(input.startAt);
  return {
    videoId,
    ...(title ? { title } : {}),
    ...(startAt ? { startAt } : {}),
  };
}

export function buildPlayerHref(params: WatchDeepLinkParams): string {
  const query = new URLSearchParams({ videoId: params.videoId });
  if (params.title) query.set('title', params.title);
  if (params.startAt) query.set('startAt', params.startAt);
  return `/player?${query.toString()}`;
}
