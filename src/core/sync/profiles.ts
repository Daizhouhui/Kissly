import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { err, ok, toAppError, type Result } from '../foundation/result';
import { t, tk } from '../i18n';
import { WEBDAV_PROVIDERS, type WebdavProvider } from './webdav-providers.data';

export { WEBDAV_PROVIDERS, type WebdavProvider } from './webdav-providers.data';

/**
 * Resolve a provider catalog key (held on the preset descriptor) against the
 * given language. Provider preset labels live in the core i18n catalog; this
 * keeps the preset table free of translated UI copy.
 */
export function providerCopy(key: string, lang?: string): string {
  return t(lang ?? 'zh-CN', key);
}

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
  if (!normalized) return tk('webdav.error.serverUrlRequired');
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return tk('webdav.error.urlInvalid');
  }
  if (parsed.protocol === 'https:') return null;
  if (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname)) return null;
  if (parsed.protocol === 'http:') {
    return tk('webdav.error.httpsRequiredStrict');
  }
  return tk('webdav.error.httpsRequired');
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
    return new URL(url).hostname.replace(/^www\./, '') || tk('webdav.profile.defaultName');
  } catch {
    return tk('webdav.profile.defaultName');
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
