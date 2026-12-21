const THUMBNAIL_BASE = 'https://i.ytimg.com/vi';
// 旧版本曾把低清/缩略尺寸封面缓存在 i.ytimg.com 地址下。给正式封面加版本参数，
// 改变 expo-image 的缓存 key，强制重新拉取 1280×720 版本。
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
 * 视频封面候选地址，按清晰度从高到低排列。
 *
 * YouTube feed 返回的签名 hq720.jpg?sqp=... 可能实际只有 720×404（WebP），
 * 因此不能因为路径含 hq720 就优先使用；必须先生成不带签名的 1280×720
 * maxresdefault / hq720 地址，再回退原地址，最后才是 480×360 的 hqdefault。
 * 非 YouTube 域名的自定义封面保持优先，避免被生成的地址覆盖。
 */
export function videoThumbnailCandidates(
  videoId: string,
  preferred?: string
): string[] {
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

/** 当前视频应优先请求的高清封面地址。 */
export function highResolutionThumbnail(
  videoId: string,
  preferred?: string
): string {
  return videoThumbnailCandidates(videoId, preferred)[0] ?? '';
}