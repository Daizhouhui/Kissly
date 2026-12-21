const AVATAR_HOSTS = [
  'yt3.ggpht.com',
  'yt3.googleusercontent.com',
  'yt3.youtube.com',
  'lh3.googleusercontent.com',
];

/** 统一头像请求档位：400×400，覆盖首页 68dp 与频道页 110dp 在 3x 屏下的像素需求。 */
export const YOUTUBE_AVATAR_SIZE = 400;

/**
 * 只接受 YouTube 头像域名，并把 URL 里的 `=s<数字>` 尺寸参数统一改成目标尺寸。
 * 例如 `...=s176-c-k-c0x00ffffff-no-rj-mo` -> `...=s400-c-k-c0x00ffffff-no-rj-mo`。
 * 非白名单域名或非 https 返回空字符串，防止页面注入任意图片地址。
 */
export function upgradeYoutubeAvatarUrl(
  raw: unknown,
  size: number = YOUTUBE_AVATAR_SIZE
): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  const url = value.indexOf('//') === 0 ? `https:${value}` : value;
  const match = url.match(/^https:\/\/([^/?#]+)\//i);
  if (!match) return '';
  const host = match[1].replace(/:\d+$/, '').toLowerCase();
  if (!AVATAR_HOSTS.some((allowed) => host === allowed)) return '';
  const targetSize = Math.max(
    1,
    Math.floor(Number.isFinite(size) ? size : YOUTUBE_AVATAR_SIZE)
  );
  return url.replace(/=s\d+(?=$|[-?&#])/i, `=s${targetSize}`);
}

/**
 * 兼容旧调用：校验来源并把头像升级到统一的 s400。
 */
export function normalizeYoutubeAvatarUrl(raw: unknown): string {
  return upgradeYoutubeAvatarUrl(raw, YOUTUBE_AVATAR_SIZE);
}