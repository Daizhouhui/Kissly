const THUMBNAIL_BASE = 'https://i.ytimg.com/vi';

function isHighResolutionThumbnail(url: string): boolean {
  return /\/(?:maxresdefault|hq720)(?:_[^/]*)?\.(?:jpe?g|webp)(?:\?|$)/i.test(url);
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
 * 大图卡片和播放页加载海报使用最高档；原地址如果本身就是 720P/最高档则优先保留，
 * 避免丢掉自定义封面或带签名的地址。调用方在图片加载失败时按顺序回退下一项。
 */
export function videoThumbnailCandidates(
  videoId: string,
  preferred?: string
): string[] {
  const id = String(videoId ?? '').trim();
  const original = String(preferred ?? '').trim();
  const urls: Array<string | undefined> = [];
  if (original && isHighResolutionThumbnail(original)) urls.push(original);
  if (id) {
    urls.push(`${THUMBNAIL_BASE}/${id}/maxresdefault.jpg`);
    urls.push(`${THUMBNAIL_BASE}/${id}/hq720.jpg`);
  }
  if (original) urls.push(original);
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