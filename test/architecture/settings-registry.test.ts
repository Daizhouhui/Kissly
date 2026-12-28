import { CORE_MESSAGES } from '../../src/core/foundation/i18n';
import {
  DEFAULT_SETTINGS,
  resettableSettingKeys,
  SETTINGS_DESCRIPTOR_MAP,
  SETTINGS_REGISTRY,
  syncedSettingKeys,
  type SettingsKey,
} from '../../src/core/settings';

describe('architecture: settings registry completeness', () => {
  it('every Settings key has exactly one descriptor', () => {
    const settingKeys = Object.keys(DEFAULT_SETTINGS) as SettingsKey[];
    const registered = SETTINGS_REGISTRY.map((item) => item.key);
    expect(new Set(registered).size).toBe(registered.length);
    expect([...registered].sort()).toEqual([...settingKeys].sort());
    for (const key of settingKeys) {
      expect(SETTINGS_DESCRIPTOR_MAP[key]).toBeDefined();
    }
  });

  it('every descriptor has a resolvable label in every shipped language', () => {
    for (const descriptor of SETTINGS_REGISTRY) {
      for (const lang of ['zh-CN', 'zh-TW', 'en-US'] as const) {
        expect(CORE_MESSAGES[lang][descriptor.labelKey]).toBeTruthy();
      }
    }
  });

  it('sync flags match the WebDAV sync whitelist', () => {
    expect(syncedSettingKeys().sort()).toEqual(['learningLang', 'sourceLang', 'targetLang']);
    expect(syncedSettingKeys()).not.toContain('webdav');
    expect(syncedSettingKeys()).not.toContain('interfaceLang');
  });

  it('security-sensitive and internal keys are excluded from reset', () => {
    expect(resettableSettingKeys()).not.toContain('webdav');
    expect(resettableSettingKeys()).not.toContain('designVersion');
    expect(SETTINGS_DESCRIPTOR_MAP.webdav.sensitive).toBe(true);
    expect(SETTINGS_DESCRIPTOR_MAP.designVersion.searchable).toBe(false);
  });

  it('every searchable setting declares search keywords or a label', () => {
    const searchable = SETTINGS_REGISTRY.filter((item) => item.searchable);
    expect(searchable.length).toBeGreaterThan(20);
    for (const descriptor of searchable) {
      expect(Boolean(descriptor.labelKey) || Boolean(descriptor.keywords?.length)).toBe(true);
    }
  });
});
