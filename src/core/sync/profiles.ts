import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { err, ok, toAppError, type Result } from '../foundation/result';
import { tr } from '../i18n';

/** WebDAV URL validation, saved profiles and provider presets. */

export const WEBDAV_PROFILES_STORAGE_KEY = 'webdavProfiles:v1';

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

function cleanText(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() || fallback : fallback;
}

export function normalizeWebdavServerUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/**
 * Every WebDAV request carries Basic credentials, so plain http would expose
 * the account password on the network. Only https is allowed; loopback hosts
 * (localhost / 127.0.0.1 / ::1) are exempt for local NAS debugging.
 * Returns a user-facing message, or null when the URL is valid.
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

function normalizeFolder(value: unknown): string {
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
        updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0,
      },
    ];
  });
}

export function findMatchingWebdavProfile(
  profiles: WebdavSavedProfile[],
  config: ProfileConfig,
): WebdavSavedProfile | undefined {
  const url = normalizeWebdavServerUrl(config.url);
  const username = config.username.trim().toLowerCase();
  const folder = normalizeFolder(config.folder);
  return profiles.find(
    (profile) =>
      normalizeWebdavServerUrl(profile.url) === url &&
      profile.username.trim().toLowerCase() === username &&
      profile.folder === folder,
  );
}

export function upsertWebdavProfile(
  profiles: WebdavSavedProfile[],
  profile: WebdavSavedProfile,
): WebdavSavedProfile[] {
  const index = profiles.findIndex((item) => item.id === profile.id);
  if (index < 0) return [...profiles, profile];
  const next = [...profiles];
  next[index] = profile;
  return next;
}

export function newWebdavProfileId(): string {
  return `webdav-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export type WebdavProvider = {
  id: string;
  name: string;
  url: string;
  usernamePlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  helpUrl: string;
  helpLabel: string;
  note?: string;
};

export const WEBDAV_PROVIDERS: WebdavProvider[] = [
  {
    id: 'jianguoyun',
    name: '坚果云',
    url: 'https://dav.jianguoyun.com/dav/',
    usernamePlaceholder: '坚果云注册邮箱',
    passwordLabel: '应用密码',
    passwordPlaceholder: '第三方应用密码',
    helpUrl: 'https://www.jianguoyun.com/#/safety',
    helpLabel: '打开坚果云生成应用密码',
  },
  {
    id: '123pan',
    name: '123云盘',
    url: 'https://webdav.123pan.cn/webdav',
    usernamePlaceholder: '123云盘账号',
    passwordLabel: '应用密码',
    passwordPlaceholder: '第三方挂载应用密码',
    helpUrl: 'https://www.123pan.com/thirdPartyMount',
    helpLabel: '打开 123 云盘生成挂载密码',
    note: '在「第三方挂载」里生成应用密码，服务器地址保持 /webdav 路径。',
  },
  {
    id: 'ctfile',
    name: '城通网盘',
    url: 'https://webdav.ctfile.com/',
    usernamePlaceholder: '城通网盘账号',
    passwordLabel: '账号密码',
    passwordPlaceholder: '城通网盘登录密码',
    helpUrl: 'https://www.ctfile.com/',
    helpLabel: '打开城通网盘获取 WebDAV 信息',
    note: '城通 WebDAV 条款不支持同步/备份，地址也可能需要补全个人专属路径。',
  },
  {
    id: 'koofr',
    name: 'Koofr',
    url: 'https://app.koofr.net/dav/Koofr',
    usernamePlaceholder: 'Koofr 登录邮箱',
    passwordLabel: '应用密码',
    passwordPlaceholder: '应用专用密码',
    helpUrl: 'https://app.koofr.net',
    helpLabel: '打开 Koofr 生成应用密码',
  },
  {
    id: 'pcloud',
    name: 'pCloud',
    url: 'https://webdav.pcloud.com',
    usernamePlaceholder: 'pCloud 登录邮箱',
    passwordLabel: '账号密码',
    passwordPlaceholder: 'pCloud 登录密码',
    helpUrl: 'https://help.pcloud.com/article/webdav',
    helpLabel: '查看 pCloud WebDAV 设置',
    note: '欧洲区账号请把地址改为 https://ewebdav.pcloud.com。',
  },
  {
    id: 'infinicloud',
    name: 'InfiniCLOUD',
    url: 'https://你的节点.infini-cloud.net/dav/',
    usernamePlaceholder: 'InfiniCLOUD 用户 ID',
    passwordLabel: '应用密码',
    passwordPlaceholder: '外部应用连接密码',
    helpUrl: 'https://infini-cloud.net/en/support_service_aboutwebdav.html',
    helpLabel: '查看 InfiniCLOUD WebDAV 设置',
    note: '每个账号的节点地址不同，请把「你的节点」替换为 My Page 显示的地址。',
  },
];

export function normalizeServerUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export function findWebdavProvider(url: string): WebdavProvider | undefined {
  const normalizedUrl = normalizeServerUrl(url);
  return WEBDAV_PROVIDERS.find((provider) => {
    const baseUrl = normalizeServerUrl(provider.url);
    return normalizedUrl === baseUrl || normalizedUrl.startsWith(`${baseUrl}/`);
  });
}

export function webdavProfileNameFor(url: string): string {
  const provider = findWebdavProvider(url);
  if (provider) return provider.name;
  try {
    return new URL(url).hostname.replace(/^www\./, '') || tr('自定义 WebDAV');
  } catch {
    return tr('自定义 WebDAV');
  }
}

export type WebdavProfileRepository = {
  load(): Promise<Result<WebdavSavedProfile[]>>;
  save(profiles: WebdavSavedProfile[]): Promise<Result<void>>;
};

export function createWebdavProfileRepository(options: {
  kv: KeyValueStore;
  storageKey?: string;
  logger?: Logger;
}): WebdavProfileRepository {
  const key = options.storageKey ?? WEBDAV_PROFILES_STORAGE_KEY;
  return {
    async load() {
      try {
        const raw = await options.kv.get<unknown>(key);
        return ok(normalizeWebdavProfiles(raw));
      } catch (error) {
        const appError = toAppError(error, 'storage');
        options.logger?.warn('webdav profiles load failed', { key }, appError);
        return err(appError);
      }
    },
    async save(profiles) {
      try {
        await options.kv.set(key, normalizeWebdavProfiles(profiles));
        return ok(undefined);
      } catch (error) {
        const appError = toAppError(error, 'storage');
        options.logger?.warn('webdav profiles save failed', { key }, appError);
        return err(appError);
      }
    },
  };
}
