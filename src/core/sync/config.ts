import type { SecretsService } from '../foundation/secrets';
import { AppError } from '../foundation/result';
import type { Settings, WebDavConfig } from '../settings';
import { webdavServerUrlError } from './profiles';

/** Resolve the effective WebDAV config: settings block + SecureStore password. */
export async function resolveWebdavConfig(
  settings: Settings,
  secrets: SecretsService,
): Promise<WebDavConfig> {
  const storedPassword = await secrets.getSecret('webdavPassword');
  return {
    ...settings.webdav,
    password: settings.webdav.password || storedPassword,
  };
}

/** Validate a WebDAV config before connecting; returns an AppError or null. */
export function validateWebdavConfig(
  config: Pick<WebDavConfig, 'url' | 'username' | 'password'>,
): AppError | null {
  if (!config.url.trim()) {
    return AppError.parse('请填写 WebDAV 地址', { code: 'webdav-config', retryable: false });
  }
  const urlError = webdavServerUrlError(config.url);
  if (urlError) {
    return AppError.parse(urlError, { code: 'webdav-url', retryable: false });
  }
  if (!config.username.trim()) {
    return AppError.auth('请填写 WebDAV 用户名', { code: 'webdav-config', retryable: false });
  }
  if (!config.password) {
    return AppError.auth('请填写 WebDAV 应用密码', { code: 'webdav-config', retryable: false });
  }
  return null;
}
