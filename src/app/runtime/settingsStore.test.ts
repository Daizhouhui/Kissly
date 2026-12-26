import { DEFAULT_SETTINGS, type Settings, type SettingsRepository } from '@/src/core/settings';
import { err, ok } from '@/src/core/foundation';
import { getActiveLanguage } from '@/src/app/i18n/i18nFacade';
import { createSettingsStore } from './settingsStore';

function createRepository(initial: Settings = DEFAULT_SETTINGS) {
  let stored = initial;
  let failSave = false;
  const repository: SettingsRepository = {
    async load() {
      return ok(stored);
    },
    async save(next) {
      if (failSave) return err(new Error('disk full') as never);
      stored = next;
      return ok(undefined);
    },
  };
  return {
    repository,
    setFailSave(value: boolean) {
      failSave = value;
    },
    getStored: () => stored,
  };
}

describe('createSettingsStore', () => {
  it('hydrates from the repository', async () => {
    const repo = createRepository({ ...DEFAULT_SETTINGS, interfaceLang: 'en-US' });
    const store = createSettingsStore(repo.repository);
    expect(store.getSnapshot().hydrated).toBe(false);
    await store.hydrate();
    expect(store.getSnapshot().hydrated).toBe(true);
    expect(store.getSnapshot().settings.interfaceLang).toBe('en-US');
    expect(getActiveLanguage()).toBe('en-US');
  });

  it('patches optimistically and persists', async () => {
    const repo = createRepository();
    const store = createSettingsStore(repo.repository);
    await store.hydrate();
    const result = await store.patch({ theme: 'dark' });
    expect(result.ok).toBe(true);
    expect(store.getSnapshot().settings.theme).toBe('dark');
    expect(repo.getStored().theme).toBe('dark');
  });

  it('rolls back when saving fails', async () => {
    const repo = createRepository();
    const store = createSettingsStore(repo.repository);
    await store.hydrate();
    repo.setFailSave(true);
    const result = await store.patch({ theme: 'dark' });
    expect(result.ok).toBe(false);
    expect(store.getSnapshot().settings.theme).toBe(DEFAULT_SETTINGS.theme);
  });

  it('resets resettable preferences only', async () => {
    const repo = createRepository();
    const store = createSettingsStore(repo.repository);
    await store.hydrate();
    await store.patch({
      theme: 'dark',
      webdav: { ...DEFAULT_SETTINGS.webdav, enabled: true, url: 'https://x' },
    });
    const result = await store.reset();
    expect(result.ok).toBe(true);
    expect(store.getSnapshot().settings.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(store.getSnapshot().settings.webdav.enabled).toBe(true);
  });

  it('replaces settings wholesale and notifies subscribers', async () => {
    const repo = createRepository();
    const store = createSettingsStore(repo.repository);
    await store.hydrate();
    let notified = 0;
    const unsubscribe = store.subscribe(() => {
      notified += 1;
    });
    const next: Settings = { ...DEFAULT_SETTINGS, interfaceLang: 'zh-TW' };
    const result = await store.replace(next);
    expect(result.ok).toBe(true);
    expect(store.getSnapshot().settings.interfaceLang).toBe('zh-TW');
    expect(getActiveLanguage()).toBe('zh-TW');
    expect(notified).toBeGreaterThan(0);
    unsubscribe();
  });
});
