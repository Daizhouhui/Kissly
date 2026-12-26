import { createMemorySecretStore, createSecretsService } from '../../foundation';
import {
  createSecretsSnapshot,
  getActiveOpenAiKey,
  getOpenAiProfileKey,
  readTranslationSecrets,
} from '../apiKeys';
import { makeSettings } from './helpers';

describe('translation credentials via SecureStore interface', () => {
  it('reads provider keys through the injected secret store', async () => {
    const store = createMemorySecretStore();
    const secrets = createSecretsService(store);
    await secrets.setSecret('deepseek', 'ds-key');
    await secrets.setSecret('siliconflow', 'sf-key');
    await secrets.setSecret('openrouter', 'or-key');
    await secrets.setSecret('openaiProfile-default', 'oa-key');
    await secrets.setSecret('openaiProfile-work', 'work-key');

    const settings = makeSettings({
      openaiProfiles: [
        { id: 'default', name: 'Default', baseUrl: 'https://api.openai.com/v1', model: 'm' },
        { id: 'work', name: 'Work', baseUrl: 'https://work.example.com/v1', model: 'm' },
      ],
      openaiProfileId: 'work',
    });

    expect(await getOpenAiProfileKey(secrets, 'default')).toBe('oa-key');
    expect(await getActiveOpenAiKey(secrets, settings)).toBe('work-key');
    expect(await readTranslationSecrets(secrets, settings.openaiProfiles)).toEqual({
      deepseek: 'ds-key',
      siliconflow: 'sf-key',
      openrouter: 'or-key',
      openai: { default: 'oa-key', work: 'work-key' },
    });
  });

  it('returns empty strings when keys are missing or the store fails', async () => {
    const store = createMemorySecretStore();
    const secrets = createSecretsService(store);
    expect(await secrets.getSecret('deepseek')).toBe('');
    const failingStore = {
      get: async () => {
        throw new Error('secure store unavailable');
      },
      set: async () => {},
      delete: async () => {},
    };
    const failingSecrets = createSecretsService(failingStore);
    expect(await failingSecrets.getSecret('deepseek')).toBe('');
    expect(await getActiveOpenAiKey(failingSecrets, makeSettings())).toBe('');
  });

  it('caches a secrets snapshot and dedupes concurrent reads', async () => {
    const store = createMemorySecretStore();
    const secrets = createSecretsService(store);
    await secrets.setSecret('deepseek', 'ds-key');
    let reads = 0;
    const counting = {
      ...secrets,
      getSecret: async (name: string) => {
        reads += 1;
        return secrets.getSecret(name);
      },
    };
    const snapshot = createSecretsSnapshot({
      secrets: counting,
      getProfiles: () => makeSettings().openaiProfiles,
    });
    expect(snapshot.peek()).toBeNull();
    const [first, second] = await Promise.all([snapshot.read(), snapshot.read()]);
    expect(first).toEqual(second);
    expect(first.deepseek).toBe('ds-key');
    expect(snapshot.peek()).toEqual(first);
    const readsAfterFirst = reads;
    await snapshot.read();
    expect(reads).toBe(readsAfterFirst);
    snapshot.cache({ deepseek: 'cached', siliconflow: '', openrouter: '', openai: {} });
    expect(snapshot.peek()?.deepseek).toBe('cached');
  });

  it('warm-up swallows failures and retries on the next read', async () => {
    let attempts = 0;
    const flaky = {
      getSecret: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('transient');
        return 'ok';
      },
      setSecret: async () => {},
      deleteSecret: async () => {},
    };
    const snapshot = createSecretsSnapshot({ secrets: flaky, getProfiles: () => [] });
    snapshot.warm();
    await new Promise((resolve) => setImmediate(resolve));
    expect(snapshot.peek()).toBeNull();
    const value = await snapshot.read();
    expect(value.deepseek).toBe('ok');
  });
});
