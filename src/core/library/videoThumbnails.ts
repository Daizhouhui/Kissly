const THUMBNAIL_BASE = 'https://i.ytimg.com/vi';
// Older versions cached low-res thumbnails under i.ytimg.com. A version query
// changes the expo-image cache key and forces a fresh 1280×720 fetch.
const THUMBNAIL_CACHE_PARAM = 'kissly_thumb=v2';

function withThumbnailCacheBust(url: string): string {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}${THUMBNAIL_CACHE_PARAM}`;
}

function isYoutubeThumbnailHost(url: string): boolean {
  return /^https?:\/\/(?:i\.ytimg\.com|img\.youtube\.com)(?:[/:?#]|$)/i.test(url);
}

function uniqueUrls(urls: Array<string | undefined>): string[] {
  const result: string[] = [];
  for (const candidate of urls) {
    const url = String(candidate ?? '').trim();
    if (url && !result.includes(url)) result.push(url);
  }
  return result;
}

/**
 * Video thumbnail candidates ordered from highest to lowest quality.
 *
 * Signed hq720.jpg?sqp=... URLs from the YouTube feed may actually be 720×404
 * WebP, so a path containing hq720 is not preferred automatically: generate
 * unsigned 1280×720 maxresdefault / hq720 first, then the original URL, then
 * the 480×360 hqdefault fallback. Non-YouTube custom thumbnails stay first.
 */
export function videoThumbnailCandidates(videoId: string, preferred?: string): string[] {
  const id = String(videoId ?? '').trim();
  const original = String(preferred ?? '').trim();
  const keepOriginalFirst = !!original && (!id || !isYoutubeThumbnailHost(original));
  const urls: Array<string | undefined> = [];

  if (keepOriginalFirst) urls.push(original);
  if (id) {
    urls.push(withThumbnailCacheBust(`${THUMBNAIL_BASE}/${id}/maxresdefault.jpg`));
    urls.push(withThumbnailCacheBust(`${THUMBNAIL_BASE}/${id}/hq720.jpg`));
  }
  if (original && !keepOriginalFirst) urls.push(original);
  if (id) urls.push(`${THUMBNAIL_BASE}/${id}/hqdefault.jpg`);

  return uniqueUrls(urls);
}

/** High-resolution thumbnail to request first for a video. */
export function highResolutionThumbnail(videoId: string, preferred?: string): string {
  return videoThumbnailCandidates(videoId, preferred)[0] ?? '';
}
