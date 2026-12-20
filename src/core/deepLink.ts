export type WatchDeepLinkParams = {
  videoId: string;
  title?: string;
  startAt?: string;
};

function firstString(value: unknown): string {
  if (Array.isArray(value)) return firstString(value[0]);
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Parse `kissly://watch?v=<id>` (and `videoId=` / optional title/startAt)
 * into the same params the player route already understands.
 */
export function parseWatchDeepLinkParams(input: {
  v?: unknown;
  videoId?: unknown;
  title?: unknown;
  startAt?: unknown;
}): WatchDeepLinkParams | null {
  const videoId = firstString(input.v) || firstString(input.videoId);
  if (!/^[A-Za-z0-9_-]{6,32}$/.test(videoId)) return null;
  const title = firstString(input.title);
  const startAt = firstString(input.startAt);
  return {
    videoId,
    ...(title ? { title } : {}),
    ...(startAt ? { startAt } : {}),
  };
}