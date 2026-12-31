export const YOUTUBE_LOGIN_PROBE_URL = 'https://m.youtube.com/feed/channels?hl=zh-CN';

const ALLOWED_HOSTS = [
  'youtube.com',
  'google.com',
  'gstatic.com',
  'googleusercontent.com',
  'ggpht.com',
  'youtube-nocookie.com',
];

export const YOUTUBE_PROBE_ORIGIN_WHITELIST = [
  'https://youtube.com',
  'https://*.youtube.com',
  'https://google.com',
  'https://*.google.com',
  'https://gstatic.com',
  'https://*.gstatic.com',
  'https://googleusercontent.com',
  'https://*.googleusercontent.com',
  'https://ggpht.com',
  'https://*.ggpht.com',
  'https://youtube-nocookie.com',
  'https://*.youtube-nocookie.com',
] as const;

function isAllowedHost(host: string): boolean {
  return ALLOWED_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

export function isAllowedYoutubeProbeUrl(rawUrl: string): boolean {
  const value = String(rawUrl ?? '').trim();
  if (!value) return false;
  if (/^about:(?:blank|srcdoc)?$/i.test(value)) return true;
  const match = value.match(/^https:\/\/([^/?#]+)(?:[/?#]|$)/i);
  if (!match) return false;
  const host = match[1].replace(/:\d+$/, '').toLowerCase();
  return isAllowedHost(host);
}

const AVATAR_HOSTS = [
  'yt3.ggpht.com',
  'yt3.googleusercontent.com',
  'yt3.youtube.com',
  'lh3.googleusercontent.com',
];

export const YOUTUBE_AVATAR_SIZE = 400;

export function upgradeYoutubeAvatarUrl(raw: unknown, size: number = YOUTUBE_AVATAR_SIZE): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  const url = value.indexOf('//') === 0 ? `https:${value}` : value;
  const match = url.match(/^https:\/\/([^/?#]+)\//i);
  if (!match) return '';
  const host = match[1].replace(/:\d+$/, '').toLowerCase();
  if (!AVATAR_HOSTS.some((allowed) => host === allowed)) return '';
  const targetSize = Math.max(1, Math.floor(Number.isFinite(size) ? size : YOUTUBE_AVATAR_SIZE));
  return url.replace(/=s\d+(?=$|[-?&#])/i, `=s${targetSize}`);
}

export function normalizeYoutubeAvatarUrl(raw: unknown): string {
  return upgradeYoutubeAvatarUrl(raw, YOUTUBE_AVATAR_SIZE);
}
