import { tr } from './i18n';

export type WebdavSavedProfile = {
  id: string;
  name: string;
  providerId: string;
  url: string;
  username: string;
  folder: string;
  updatedAt: number;
};

type ProfileConfig = Pick<WebdavSavedProfile, 'url' | 'username' | 'folder'>;

function cleanText(value: unknown, fallback = '') {
  return typeof value === 'string' ? value.trim() || fallback : fallback;
}

export function normalizeWebdavServerUrl(value: string) {
  return value.trim().replace(/\/+$/, '');
}

function isLoopbackHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/**
 * WebDAV 每个请求都携带 Basic 凭据，明文 http 会把账号密码暴露在网络上。
 * 仅允许 https://；本机回环地址（localhost / 127.0.0.1 / ::1）豁免，便于本机 NAS 调试。
 * 返回中文错误提示，合法时返回 null。
 */
export function webdavServerUrlError(value: string): string | null {
  const normalized = normalizeWebdavServerUrl(value);
  if (!normalized) return tr('请填写 WebDAV 服务器地址');
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return tr('WebDAV 地址格式不正确，请输入以 https:// 开头的完整地址');
  }
  if (parsed.protocol === 'https:') return null;
  if (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname)) return null;
  if (parsed.protocol === 'http:') {
    return tr('WebDAV 地址必须使用 https://（明文 http 会暴露账号密码，仅本机回环地址可豁免）');
  }
  return tr('WebDAV 地址必须使用 https://');
}

function normalizeFolder(value: unknown) {
  return cleanText(value, 'Kissly').replace(/^\/+|\/+$/g, '') || 'Kissly';
}

export function normalizeWebdavProfiles(value: unknown): WebdavSavedProfile[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const raw = item as Partial<WebdavSavedProfile>;
    const id = cleanText(raw.id);
    const url = cleanText(raw.url);
    if (!id || !url || seen.has(id)) return [];
    seen.add(id);
    return [
      {
        id,
        name: cleanText(raw.name, 'WebDAV'),
        providerId: cleanText(raw.providerId),
        url,
        username: cleanText(raw.username),
        folder: normalizeFolder(raw.folder),
        updatedAt: Number.isFinite(Number(raw.updatedAt))
          ? Number(raw.updatedAt)
          : 0,
      },
    ];
  });
}

export function findMatchingWebdavProfile(
  profiles: WebdavSavedProfile[],
  config: ProfileConfig
) {
  const url = normalizeWebdavServerUrl(config.url);
  const username = config.username.trim().toLowerCase();
  const folder = normalizeFolder(config.folder);
  return profiles.find(
    (profile) =>
      normalizeWebdavServerUrl(profile.url) === url &&
      profile.username.trim().toLowerCase() === username &&
      profile.folder === folder
  );
}

export function upsertWebdavProfile(
  profiles: WebdavSavedProfile[],
  profile: WebdavSavedProfile
) {
  const index = profiles.findIndex((item) => item.id === profile.id);
  if (index < 0) return [...profiles, profile];
  const next = [...profiles];
  next[index] = profile;
  return next;
}

export function newWebdavProfileId() {
  return `webdav-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}
