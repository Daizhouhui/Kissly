import { createMemoryKeyValueStore } from '../../src/core/foundation/kv';
import { createLogBuffer, createLogger } from '../../src/core/foundation/log';
import { AppError } from '../../src/core/foundation/result';
import {
  applySettingsPatch,
  createKvSettingsRepository,
  createSettingsPageController,
  DEFAULT_SETTINGS,
  INITIAL_SETTINGS_PAGE_STATE,
  normalizeSettings,
  pickSyncedSettings,
  redactSettingsForExport,
  resetSettingsToDefaults,
  resolveSettings,
  searchSettings,
  selectSearchResults,
  selectSettingsSections,
  SETTINGS_DESCRIPTOR_MAP,
  SETTINGS_REGISTRY,
  settingsPageReducer,
  syncedSettingKeys,
  resettableSettingKeys,
  type Settings,
} from '../../src/core/settings';
import { DEFAULT_SETTINGS as LEGACY_DEFAULTS } from '../../src/core/settings/defaults';

describe('settings/registry', () => {
  it('registers every settings key exactly once with defaults aligned', () => {
    const keys = SETTINGS_REGISTRY.map((item) => item.key);
    const defaultKeys = Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>;
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.sort()).toEqual([...defaultKeys].sort());
    for (const key of defaultKeys) {
      expect(SETTINGS_DESCRIPTOR_MAP[key]).toBeDefined();
      expect(SETTINGS_DESCRIPTOR_MAP[key].labelKey.startsWith('settings.')).toBe(true);
    }
  });

  it('marks only the language pair as synced and matches legacy defaults', () => {
    expect(syncedSettingKeys().sort()).toEqual(['learningLang', 'sourceLang', 'targetLang']);
    expect(pickSyncedSettings(DEFAULT_SETTINGS)).toEqual({
      sourceLang: 'auto',
      targetLang: 'zh-CN',
      learningLang: 'en',
    });
    expect(LEGACY_DEFAULTS).toBe(DEFAULT_SETTINGS);
    expect(resettableSettingKeys()).not.toContain('webdav');
    expect(resettableSettingKeys()).not.toContain('designVersion');
    expect(SETTINGS_DESCRIPTOR_MAP.webdav.sensitive).toBe(true);
  });

  it('searches by key, label and keywords with ranking', () => {
    const all = searchSettings('  ');
    expect(all.length).toBe(SETTINGS_REGISTRY.filter((item) => item.searchable).length);
    expect(all[0].score).toBe(0);
    const provider = searchSettings('provider');
    expect(provider[0].key).toBe('provider');
    expect(provider[0].score).toBe(100);
    const dark = searchSettings('dark');
    expect(dark.some((item) => item.key === 'theme')).toBe(true);
    const zh = searchSettings('字幕', { 'settings.subtitle.label': '字幕偏好' });
    expect(zh.some((item) => item.key === 'subtitle')).toBe(true);
    expect(searchSettings('zzzz-missing')).toEqual([]);
    const selected = selectSearchResults('provider', (key) => key);
    expect(selected[0].key).toBe('provider');
  });
});

describe('settings/state', () => {
  it('applies deep patches and keeps references stable for no-op patches', () => {
    const current = normalizeSettings(DEFAULT_SETTINGS);
    const same = applySettingsPatch(current, { provider: current.provider });
    expect(same).toBe(current);
    const patched = applySettingsPatch(current, {
      subtitle: { fontSize: 24 },
      webdav: { enabled: true },
    });
    expect(patched.subtitle.fontSize).toBe(24);
    expect(patched.subtitle.mode).toBe(current.subtitle.mode);
    expect(patched.webdav.enabled).toBe(true);
    expect(patched.webdav.url).toBe(current.webdav.url);
    expect(patched).not.toBe(current);
  });

  it('resets resettable keys while preserving credentials and design version', () => {
    const modified = applySettingsPatch(normalizeSettings(DEFAULT_SETTINGS), {
      theme: 'dark',
      webdav: { username: 'alice', password: 'secret' },
    });
    const reset = resetSettingsToDefaults(modified);
    expect(reset.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(reset.webdav.username).toBe('alice');
    expect(reset.webdav.password).toBe('secret');
    expect(reset.designVersion).toBe(DEFAULT_SETTINGS.designVersion);
  });

  it('redacts the webdav password for export', () => {
    const modified = applySettingsPatch(normalizeSettings(DEFAULT_SETTINGS), {
      webdav: { password: 'top-secret' },
    });
    expect(modified.webdav.password).toBe('top-secret');
    expect(redactSettingsForExport(modified).webdav.password).toBe('');
    expect(modified.webdav.password).toBe('top-secret');
  });

  it('drives the settings page state machine', () => {
    let state = INITIAL_SETTINGS_PAGE_STATE;
    expect(state.status).toBe('loading');
    expect(settingsPageReducer(state, { type: 'query', query: 'x' })).toBe(state);
    expect(settingsPageReducer(state, { type: 'patch', patch: { theme: 'dark' } })).toBe(state);
    expect(settingsPageReducer(state, { type: 'reset' })).toBe(state);

    const loaded = settingsPageReducer(state, {
      type: 'load-success',
      settings: normalizeSettings(DEFAULT_SETTINGS),
    });
    expect(loaded.status).toBe('data');
    if (loaded.status !== 'data') throw new Error('expected data');
    state = settingsPageReducer(loaded, { type: 'query', query: 'theme' });
    if (state.status !== 'data') throw new Error('expected data');
    expect(state.query).toBe('theme');
    state = settingsPageReducer(state, { type: 'patch', patch: { theme: 'dark' } });
    if (state.status !== 'data') throw new Error('expected data');
    expect(state.settings.theme).toBe('dark');
    state = settingsPageReducer(state, { type: 'reset' });
    if (state.status !== 'data') throw new Error('expected data');
    expect(state.settings.theme).toBe('system');
    state = settingsPageReducer(state, {
      type: 'load-error',
      error: AppError.network('offline'),
    });
    expect(state.status).toBe('error');
    state = settingsPageReducer(state, { type: 'load-start' });
    expect(state.status).toBe('loading');
  });

  it('selects and filters settings sections', () => {
    const sections = selectSettingsSections(DEFAULT_SETTINGS);
    expect(sections.length).toBeGreaterThan(5);
    expect(sections.some((section) => section.section === 'internal')).toBe(false);
    const filtered = selectSettingsSections(DEFAULT_SETTINGS, 'provider');
    expect(filtered.length).toBe(1);
    expect(filtered[0].items[0].descriptor.key).toBe('provider');
    expect(filtered[0].labelKey).toBe('settings.section.translation');
  });

  it('loads and saves through the kv repository with Result errors', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createKvSettingsRepository(kv, 'settings');
    const initial = await repo.load();
    expect(initial.ok).toBe(true);
    if (initial.ok) expect(initial.value.theme).toBe('system');

    const saved = await repo.save(
      normalizeSettings({ ...DEFAULT_SETTINGS, theme: 'dark', designVersion: 1 }),
    );
    expect(saved.ok).toBe(true);
    const loaded = await repo.load();
    if (loaded.ok) {
      expect(loaded.value.theme).toBe('dark');
      expect(loaded.value.designVersion).toBe(2);
    }

    const failingKv = {
      ...createMemoryKeyValueStore(),
      async get() {
        throw new Error('read boom');
      },
      async set() {
        throw new Error('write boom');
      },
    };
    const buffer = createLogBuffer(10);
    const failingRepo = createKvSettingsRepository(
      failingKv,
      'settings',
      createLogger({ buffer, minLevel: 'debug' }),
    );
    const failedLoad = await failingRepo.load();
    expect(failedLoad.ok).toBe(false);
    if (!failedLoad.ok) expect(failedLoad.error.kind).toBe('storage');
    const failedSave = await failingRepo.save(DEFAULT_SETTINGS);
    expect(failedSave.ok).toBe(false);
    expect(buffer.entries().length).toBe(2);
  });

  it('runs the page controller lifecycle including failures', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createKvSettingsRepository(kv);
    const changes: string[] = [];
    const controller = createSettingsPageController(repo, INITIAL_SETTINGS_PAGE_STATE, (state) =>
      changes.push(state.status),
    );
    const premature = await controller.patch({ theme: 'dark' });
    expect(premature.ok).toBe(false);

    const loaded = await controller.load();
    expect(loaded.status).toBe('data');
    const patched = await controller.patch({ theme: 'dark' });
    expect(patched.ok).toBe(true);
    const afterPatch = controller.getState();
    expect(afterPatch.status).toBe('data');
    if (afterPatch.status !== 'data') throw new Error('expected data');
    expect(afterPatch.settings.theme).toBe('dark');
    const reset = await controller.reset();
    expect(reset.ok).toBe(true);
    const afterReset = controller.getState();
    if (afterReset.status !== 'data') throw new Error('expected data');
    expect(afterReset.settings.theme).toBe('system');
    expect(controller.dispatch({ type: 'query', query: 'speech' }).status).toBe('data');

    const failingController = createSettingsPageController({
      async load() {
        return { ok: false, error: AppError.storage('nope') };
      },
      async save() {
        return { ok: false, error: AppError.storage('write nope') };
      },
    });
    const failed = await failingController.load();
    expect(failed.status).toBe('error');
    expect((await failingController.patch({ theme: 'dark' })).ok).toBe(false);

    const failingSave = createSettingsPageController({
      async load() {
        return { ok: true, value: normalizeSettings(DEFAULT_SETTINGS) };
      },
      async save() {
        return { ok: false, error: AppError.storage('write nope') };
      },
    });
    await failingSave.load();
    expect((await failingSave.patch({ theme: 'dark' })).ok).toBe(false);
    expect(failingSave.getState().status).toBe('error');
    await failingSave.load();
    expect((await failingSave.reset()).ok).toBe(false);
    expect(changes).toContain('loading');
    expect(resolveSettings(DEFAULT_SETTINGS).theme).toBe('system');
  });

  it('serializes concurrent controller patches so storage keeps both changes', async () => {
    const kv = createMemoryKeyValueStore();
    const repo = createKvSettingsRepository(kv, 'settings');
    const controller = createSettingsPageController(repo);
    await controller.load();

    const results = await Promise.all([
      controller.patch({ theme: 'dark' }),
      controller.patch({ karaokeHighlight: false }),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    const state = controller.getState();
    expect(state.status).toBe('data');
    if (state.status !== 'data') throw new Error('expected data');
    expect(state.settings.theme).toBe('dark');
    expect(state.settings.karaokeHighlight).toBe(false);
    expect(kv.snapshot().settings).toMatchObject({ theme: 'dark', karaokeHighlight: false });
  });
});
