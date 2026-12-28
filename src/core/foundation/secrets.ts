import type { Logger } from './log';

export interface SecretStore {
  get(name: string): Promise<string | null>;
  set(name: string, value: string): Promise<void>;
  delete(name: string): Promise<void>;
}

export const SECRET_KEY_PREFIX = 'kissmobile.secret.';

export type SecretName =
  | 'deepseek'
  | 'siliconflow'
  | 'openrouter'
  | 'webdavPassword'
  | `openaiProfile-${string}`
  | `webdavProfile-${string}`;

function safeSecretId(id: string): string {
  const normalized = String(id ?? '')
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized || 'default';
}

export function openaiProfileSecretName(id: string): SecretName {
  return `openaiProfile-${safeSecretId(id)}`;
}

export function webdavProfileSecretName(id: string): SecretName {
  return `webdavProfile-${safeSecretId(id)}`;
}

export function secretStorageKey(name: string): string {
  return SECRET_KEY_PREFIX + name;
}

export type SecretsService = {
  getSecret(name: string): Promise<string>;
  setSecret(name: SecretName, value: string): Promise<void>;
  deleteSecret(name: string): Promise<void>;
};

export function createSecretsService(store: SecretStore, logger?: Logger): SecretsService {
  return {
    async getSecret(name: string): Promise<string> {
      try {
        return (await store.get(secretStorageKey(name))) ?? '';
      } catch (error) {
        logger?.warn('secret read failed', { name }, error);
        return '';
      }
    },
    async setSecret(name: SecretName, value: string): Promise<void> {
      const key = secretStorageKey(name);
      if (value) await store.set(key, value);
      else await store.delete(key);
    },
    async deleteSecret(name: string): Promise<void> {
      await store.delete(secretStorageKey(name));
    },
  };
}

export function createMemorySecretStore(
  initial: Record<string, string> = {},
): SecretStore & { snapshot(): Record<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    async get(name) {
      return map.has(name) ? (map.get(name) ?? null) : null;
    },
    async set(name, value) {
      map.set(name, value);
    },
    async delete(name) {
      map.delete(name);
    },
    snapshot() {
      return Object.fromEntries(map.entries());
    },
  };
}
