import { openaiProfileSecretName, type SecretsService } from '../foundation';
import type { OpenAiProfile, Settings } from '../settings';
import { activeOpenAiProfile } from './openaiEndpoints';

export type TranslationSecrets = {
  deepseek: string;
  siliconflow: string;
  openrouter: string;
  openai: Record<string, string>;
};

/** Read the key for one OpenAI-compatible profile from SecureStore. */
export async function getOpenAiProfileKey(secrets: SecretsService, id: string): Promise<string> {
  return secrets.getSecret(openaiProfileSecretName(id));
}

/** Read the key for the active OpenAI-compatible profile. */
export async function getActiveOpenAiKey(
  secrets: SecretsService,
  settings: Pick<Settings, 'openaiProfiles' | 'openaiProfileId'>,
): Promise<string> {
  const profile = activeOpenAiProfile(settings);
  return getOpenAiProfileKey(secrets, profile.id);
}

export async function readTranslationSecrets(
  secrets: SecretsService,
  profiles: readonly OpenAiProfile[],
): Promise<TranslationSecrets> {
  const [deepseek, siliconflow, openrouter, profileEntries] = await Promise.all([
    secrets.getSecret('deepseek'),
    secrets.getSecret('siliconflow'),
    secrets.getSecret('openrouter'),
    Promise.all(
      profiles.map(
        async (profile) => [profile.id, await getOpenAiProfileKey(secrets, profile.id)] as const,
      ),
    ),
  ]);
  return {
    deepseek,
    siliconflow,
    openrouter,
    openai: Object.fromEntries(profileEntries),
  };
}

export type SecretsSnapshot = {
  read(): Promise<TranslationSecrets>;
  cache(value: TranslationSecrets): void;
  peek(): TranslationSecrets | null;
  warm(): void;
};

/**
 * Process-wide snapshot of translation engine keys. Reading SecureStore costs
 * 100-300ms per key, so the settings page renders from this snapshot after a
 * cold-start warm-up instead of flashing grey rows.
 */
export function createSecretsSnapshot(deps: {
  secrets: SecretsService;
  getProfiles: () => readonly OpenAiProfile[];
}): SecretsSnapshot {
  let snapshot: TranslationSecrets | null = null;
  let pending: Promise<TranslationSecrets> | null = null;

  const read = (): Promise<TranslationSecrets> => {
    if (snapshot) return Promise.resolve(snapshot);
    if (pending) return pending;
    const load = readTranslationSecrets(deps.secrets, deps.getProfiles())
      .then((value) => {
        snapshot = value;
        if (pending === load) pending = null;
        return value;
      })
      .catch((error: unknown) => {
        if (pending === load) pending = null;
        throw error;
      });
    pending = load;
    return load;
  };

  return {
    read,
    cache(value) {
      snapshot = value;
      pending = null;
    },
    peek() {
      return snapshot;
    },
    warm() {
      void read().catch(() => {
        // Warm-up is best effort; the settings page retries on open.
      });
    },
  };
}
