import {
  DEFAULT_SETTINGS,
  createKvSettingsRepository,
  type Settings,
  type SettingsRepository,
} from '@/src/core/settings';
import { AppError, createMemoryKeyValueStore, err, ok, type Result } from '@/src/core/foundation';
import { relativeTime } from '@/src/core/utils';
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

  it('serializes concurrent patches so neither change is lost', async () => {
    let stored = DEFAULT_SETTINGS;
    const pending: Array<{ next: Settings; resolve: (result: Result<void>) => void }> = [];
    const repository: SettingsRepository = {
      async load() {
        return ok(stored);
      },
      save(next) {
        return new Promise<Result<void>>((resolve) => {
          pending.push({ next, resolve });
        });
      },
    };
    const store = createSettingsStore(repository);
    await store.hydrate();

    const first = store.patch({ theme: 'dark' });
    const second = store.patch({ karaokeHighlight: false });
    await flushMicrotasks();
    expect(pending).toHaveLength(1);

    pending.shift()!.resolve(ok(undefined));
    await flushMicrotasks();
    expect(pending).toHaveLength(1);
    expect(pending[0].next.theme).toBe('dark');
    expect(pending[0].next.karaokeHighlight).toBe(false);

    stored = pending[0].next;
    pending.shift()!.resolve(ok(undefined));
    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult.ok).toBe(true);
    expect(secondResult.ok).toBe(true);
    expect(store.getSnapshot().settings.theme).toBe('dark');
    expect(store.getSnapshot().settings.karaokeHighlight).toBe(false);
  });

  it('rolls back only the failed patch and keeps later queued changes', async () => {
    let stored = DEFAULT_SETTINGS;
    const pending: Array<{ next: Settings; resolve: (result: Result<void>) => void }> = [];
    const repository: SettingsRepository = {
      async load() {
        return ok(stored);
      },
      save(next) {
        return new Promise<Result<void>>((resolve) => {
          pending.push({ next, resolve });
        });
      },
    };
    const store = createSettingsStore(repository);
    await store.hydrate();

    const failing = store.patch({ theme: 'dark' });
    const succeeding = store.patch({ karaokeHighlight: false });
    await flushMicrotasks();
    expect(pending).toHaveLength(1);

    pending.shift()!.resolve(err(AppError.storage('disk full')));
    await flushMicrotasks();
    // The second patch applies on the rolled-back snapshot, not on the failed one.
    expect(pending[0].next.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(pending[0].next.karaokeHighlight).toBe(false);
    stored = pending[0].next;
    pending.shift()!.resolve(ok(undefined));

    const [failedResult, okResult] = await Promise.all([failing, succeeding]);
    expect(failedResult.ok).toBe(false);
    expect(okResult.ok).toBe(true);
    expect(store.getSnapshot().settings.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(store.getSnapshot().settings.karaokeHighlight).toBe(false);
    expect(stored.karaokeHighlight).toBe(false);
    expect(stored.theme).toBe(DEFAULT_SETTINGS.theme);
  });

  it('does not fake success when the kv write fails', async () => {
    const kv = createMemoryKeyValueStore();
    const repository = createKvSettingsRepository(kv, 'settings');
    const store = createSettingsStore(repository);
    await store.hydrate();

    kv.failWrites(new Error('disk full'));
    const failed = await store.patch({ theme: 'dark' });
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.kind).toBe('storage');
    expect(store.getSnapshot().settings.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(kv.snapshot().settings).toBeUndefined();

    kv.clearFailures();
    const saved = await store.patch({ theme: 'dark' });
    expect(saved.ok).toBe(true);
    expect(kv.snapshot().settings).toMatchObject({ theme: 'dark' });
  });

  it('keeps the legacy core runtime language in sync with interface language changes', async () => {
    const repo = createRepository();
    const store = createSettingsStore(repo.repository);
    await store.hydrate();

    await store.patch({ interfaceLang: 'en-US' });
    expect(relativeTime(Date.now())).toBe('Just now');

    await store.patch({ interfaceLang: 'zh-CN' });
    expect(relativeTime(Date.now())).not.toBe('Just now');
  });
});

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}
