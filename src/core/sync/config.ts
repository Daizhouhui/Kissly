import type { SecretsService } from '../foundation/secrets';
import { AppError } from '../foundation/result';
import { tk } from '../i18n';
import type { Settings, WebDavConfig } from '../settings';
import { webdavServerUrlError } from './profiles';

/**
 * Resolve the effective WebDAV config: SecureStore password wins over the legacy
 * plaintext that older versions kept in the settings block. The KV plaintext is
 * only a one-time migration source for devices upgraded from those versions.
 */
export async function resolveWebdavConfig(
  settings: Settings,
  secrets: SecretsService,
): Promise<WebDavConfig> {
  const storedPassword = await secrets.getSecret('webdavPassword');
  return {
    ...settings.webdav,
    password: storedPassword || settings.webdav.password,
  };
}

/** Validate a WebDAV config before connecting; returns an AppError or null. */
export function validateWebdavConfig(
  config: Pick<WebDavConfig, 'url' | 'username' | 'password'>,
): AppError | null {
  if (!config.url.trim()) {
    return AppError.parse(tk('webdav.error.urlRequired'), {
      code: 'webdav-config',
      retryable: false,
    });
  }
  const urlError = webdavServerUrlError(config.url);
  if (urlError) {
    return AppError.parse(urlError, { code: 'webdav-url', retryable: false });
  }
  if (!config.username.trim()) {
    return AppError.auth(tk('webdav.error.usernameRequired'), {
      code: 'webdav-config',
      retryable: false,
    });
  }
  if (!config.password) {
    return AppError.auth(tk('webdav.error.passwordRequired'), {
      code: 'webdav-config',
      retryable: false,
    });
  }
  return null;
}
