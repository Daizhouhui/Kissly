import * as SecureStore from 'expo-secure-store';

export type SecretName =
  | 'deepseek'
  | 'siliconflow'
  | 'openrouter'
  | 'webdavPassword'
  | `openaiProfile-${string}`
  | `webdavProfile-${string}`;

const PREFIX = 'kissmobile.secret.';

// expo-secure-store rejects keys containing anything other than letters,
// digits, ".", "-" and "_", so ids are normalized before becoming key names.
// This must stay in sync with `normalizeOpenAiProfiles`: it collapses runs of
// dashes and trims them at both ends, otherwise "a--b" and "a-b" would map to
// two different SecureStore keys for the same profile id.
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

export async function getSecret(name: string): Promise<string> {
  try {
    return (await SecureStore.getItemAsync(PREFIX + name)) ?? '';
  } catch {
    return '';
  }
}

export async function setSecret(name: SecretName, value: string): Promise<void> {
  if (value) await SecureStore.setItemAsync(PREFIX + name, value);
  else await SecureStore.deleteItemAsync(PREFIX + name);
}
