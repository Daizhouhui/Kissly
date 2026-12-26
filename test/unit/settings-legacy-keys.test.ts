import { CORE_MESSAGES } from '../../src/core/foundation/i18n';
import { createMemoryKeyValueStore, type KeyValueStore } from '../../src/core/foundation/kv';
import { createLogBuffer, createLogger } from '../../src/core/foundation/log';
import {
  applyLegacyPlayerQualityPref,
  createKvSettingsRepository,
  DEFAULT_SETTINGS,
  isPlayerQualityPref,
  LEGACY_STORAGE_KEYS,
  normalizePlayerQualityPref,
  normalizeSettings,
  pickSyncedSettings,
  PLAYER_QUALITY_PREF_STORAGE_KEY,
  PLAYER_QUALITY_PREF_VALUES,
  readLegacyPlayerQualityPref,
  resetSettingsToDefaults,
  searchSettings,
  SEARCH_HISTORY_STORAGE_KEY,
  SELF_CHECK_STORAGE_KEY,
  SETTINGS_DESCRIPTOR_MAP,
} from '../../src/core/settings';

describe('settings playerQualityPref field', () => {
  it('defaults to auto and accepts every legacy quality value', () => {
    expect(DEFAULT_SETTINGS.playerQualityPref).toBe('auto');
    expect(PLAYER_QUALITY_PREF_VALUES).toEqual([
      'auto',
      'highres',
      'hd2880',
      'hd2160',
      'hd1440',
      'hd1080',
      'hd720',
      'large',
      'medium',
      'small',
      'tiny',
    ]);
    for (const value of PLAYER_QUALITY_PREF_VALUES) {
      expect(normalizePlayerQualityPref(value)).toBe(value);
      expect(isPlayerQualityPref(value)).toBe(true);
      expect(
        normalizeSettings({ ...DEFAULT_SETTINGS, playerQualityPref: value }).playerQualityPref,
      ).toBe(value);
    }
    expect(normalizePlayerQualityPref('bogus')).toBe('auto');
    expect(normalizePlayerQualityPref(undefined)).toBe('auto');
    expect(isPlayerQualityPref('bogus')).toBe(false);
  });

  it('registers as a playback enum that resets but never syncs', () => {
    const descriptor = SETTINGS_DESCRIPTOR_MAP.playerQualityPref;
    expect(descriptor).toMatchObject({
      key: 'playerQualityPref',
      kind: 'enum',
      section: 'playback',
      sync: false,
      reset: true,
      searchable: true,
      labelKey: 'settings.playerQualityPref.label',
    });
    for (const lang of ['zh-CN', 'zh-TW', 'en-US'] as const) {
      expect(CORE_MESSAGES[lang][descriptor.labelKey]).toBeTruthy();
    }
    expect(pickSyncedSettings(DEFAULT_SETTINGS)).not.toHaveProperty('playerQualityPref');
    expect(searchSettings('quality').some((item) => item.key === 'playerQualityPref')).toBe(true);
  });

  it('resets to auto while keeping the rest of the reset boundary intact', () => {
    const modified = normalizeSettings({
      ...DEFAULT_SETTINGS,
      playerQualityPref: 'hd1080',
      theme: 'dark',
      webdav: { ...DEFAULT_SETTINGS.webdav, password: 'secret' },
    });
    const reset = resetSettingsToDefaults(modified);
    expect(reset.playerQualityPref).toBe('auto');
    expect(reset.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(reset.webdav.password).toBe('secret');
  });
});

describe('settings legacy storage key ownership', () => {
  it('declares playerQualityPref, search-history and diag:self-check ownership', () => {
    expect(PLAYER_QUALITY_PREF_STORAGE_KEY).toBe('playerQualityPref');
    expect(SEARCH_HISTORY_STORAGE_KEY).toBe('search-history');
    expect(SELF_CHECK_STORAGE_KEY).toBe('diag:self-check');
    expect(LEGACY_STORAGE_KEYS).toEqual([
      expect.objectContaining({
        key: 'playerQualityPref',
        owner: 'settings',
        policy: 'migrate-to-settings',
      }),
      expect.objectContaining({
        key: 'search-history',
        owner: 'app-shell',
        policy: 'reuse-same-key',
        shape: 'string[]',
      }),
      expect.objectContaining({
        key: 'diag:self-check',
        owner: 'app-shell',
        policy: 'reuse-same-key',
      }),
    ]);
  });

  it('reads the legacy key and only fills a missing settings value', async () => {
    const kv = createMemoryKeyValueStore({ playerQualityPref: 'hd1080' });
    expect(await readLegacyPlayerQualityPref(kv)).toBe('hd1080');
    expect(
      await readLegacyPlayerQualityPref(createMemoryKeyValueStore({ playerQualityPref: 'bad' })),
    ).toBeNull();

    expect(applyLegacyPlayerQualityPref(undefined, 'hd1080')).toEqual({
      playerQualityPref: 'hd1080',
    });
    expect(applyLegacyPlayerQualityPref({ theme: 'dark' }, 'hd1080')).toEqual({
      theme: 'dark',
      playerQualityPref: 'hd1080',
    });
    expect(applyLegacyPlayerQualityPref({ playerQualityPref: 'hd2160' }, 'hd1080')).toEqual({
      playerQualityPref: 'hd2160',
    });
    expect(applyLegacyPlayerQualityPref({ theme: 'dark' }, 'bad')).toEqual({ theme: 'dark' });
  });

  it('migrates the legacy KV key on settings load without deleting it', async () => {
    const legacyOnly = createMemoryKeyValueStore({ playerQualityPref: 'hd1080' });
    const repository = createKvSettingsRepository(legacyOnly);
    const loaded = await repository.load();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value.playerQualityPref).toBe('hd1080');
    expect(loaded.value.designVersion).toBe(DEFAULT_SETTINGS.designVersion);
    expect(legacyOnly.snapshot().playerQualityPref).toBe('hd1080');

    const missingField = createMemoryKeyValueStore({
      settings: { theme: 'dark' },
      playerQualityPref: 'hd720',
    });
    const merged = await createKvSettingsRepository(missingField).load();
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    expect(merged.value.theme).toBe('dark');
    expect(merged.value.playerQualityPref).toBe('hd720');

    const explicit = createMemoryKeyValueStore({
      settings: { playerQualityPref: 'hd2160' },
      playerQualityPref: 'hd1080',
    });
    const kept = await createKvSettingsRepository(explicit).load();
    expect(kept.ok).toBe(true);
    if (!kept.ok) return;
    expect(kept.value.playerQualityPref).toBe('hd2160');

    const invalidLegacy = createMemoryKeyValueStore({ playerQualityPref: 'bogus' });
    const fallback = await createKvSettingsRepository(invalidLegacy).load();
    expect(fallback.ok).toBe(true);
    if (!fallback.ok) return;
    expect(fallback.value.playerQualityPref).toBe('auto');
  });

  it('logs legacy read failures and falls back to defaults', async () => {
    const buffer = createLogBuffer(20);
    const logger = createLogger({ scope: 'settings-legacy-test', minLevel: 'debug', buffer });
    const failingKv: KeyValueStore = {
      get: async (key) => {
        if (key === 'playerQualityPref') throw new Error('read failed');
        return undefined;
      },
      set: async () => undefined,
      delete: async () => undefined,
      keys: async () => [],
    };
    const repository = createKvSettingsRepository(failingKv, 'settings', logger);
    const loaded = await repository.load();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value.playerQualityPref).toBe('auto');
    expect(
      buffer.entries().some((entry) => entry.message === 'legacy playerQualityPref read failed'),
    ).toBe(true);
  });
});
