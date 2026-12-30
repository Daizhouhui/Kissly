import {
  CORE_MESSAGES,
  createI18n,
  i18n,
  interpolate,
  normalizeInterfaceLang,
  subscribeMissingKey,
  takeMissingKeyReports,
  translate,
  type MessageCatalog,
} from '../../src/core/foundation/i18n';
import {
  createMemorySecretStore,
  createSecretsService,
  openaiProfileSecretName,
  SECRET_KEY_PREFIX,
  secretStorageKey,
  webdavProfileSecretName,
} from '../../src/core/foundation/secrets';
import {
  createThemeBase,
  DARK_COLORS,
  LIGHT_COLORS,
  normalizeThemeAccent,
  resolveThemeMode,
} from '../../src/core/foundation/theme-base';
import { RADIUS, space, SPACING } from '../../src/core/foundation/tokens';

describe('foundation/secrets', () => {
  it('stores under the legacy prefix and sanitizes profile names', async () => {
    const store = createMemorySecretStore();
    const secrets = createSecretsService(store);
    await secrets.setSecret('deepseek', 'sk-test');
    expect(store.snapshot()[`${SECRET_KEY_PREFIX}deepseek`]).toBe('sk-test');
    expect(await secrets.getSecret('deepseek')).toBe('sk-test');
    await secrets.setSecret('deepseek', '');
    expect(store.snapshot()).toEqual({});
    expect(await secrets.getSecret('deepseek')).toBe('');

    const openai = openaiProfileSecretName('weird id:with/slash');
    expect(openai).toBe('openaiProfile-weird-id-with-slash');
    expect(webdavProfileSecretName('')).toBe('webdavProfile-default');
    expect(secretStorageKey('deepseek')).toBe('kissmobile.secret.deepseek');
  });

  it('degrades unreadable secrets to empty and surfaces write failures', async () => {
    const failing = {
      async get() {
        throw new Error('keychain unavailable');
      },
      async set() {
        throw new Error('keychain locked');
      },
      async delete() {
        throw new Error('keychain locked');
      },
    };
    const secrets = createSecretsService(failing);
    expect(await secrets.getSecret('deepseek')).toBe('');
    await expect(secrets.setSecret('deepseek', 'new-key')).rejects.toThrow('keychain locked');
    await expect(secrets.deleteSecret('deepseek')).rejects.toThrow('keychain locked');
  });
});

describe('foundation/i18n', () => {
  it('normalizes languages and translates with interpolation and fallback', () => {
    expect(normalizeInterfaceLang('en-US')).toBe('en-US');
    expect(normalizeInterfaceLang('fr')).toBe('zh-CN');
    expect(interpolate('Hello {name} {missing}', { name: 'Ada' })).toBe('Hello Ada {missing}');
    expect(interpolate('plain')).toBe('plain');
    expect(translate(CORE_MESSAGES, 'en-US', 'common.save')).toBe('Save');
    expect(translate(CORE_MESSAGES, 'zh-TW', 'common.save')).toBe('儲存');
    expect(translate(CORE_MESSAGES, 'zh-CN', 'common.save')).toBe('保存');
  });

  it('emits language changes and supports scoped keys', () => {
    const i18n = createI18n('zh-CN');
    const listener = jest.fn();
    const unsubscribe = i18n.subscribe(listener);
    expect(i18n.language).toBe('zh-CN');
    expect(i18n.t('common.retry')).toBe('重试');
    expect(i18n.setLanguage('en-US')).toBe('en-US');
    expect(listener).toHaveBeenCalledWith('en-US');
    expect(i18n.setLanguage('en-US')).toBe('en-US');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(i18n.t('common.retry')).toBe('Retry');
    expect(i18n.scope('settings').t('settings.sourceLang.label')).toBe('Original language');
    expect(i18n.scope('settings').t('common.save')).toBe('Save');
    unsubscribe();
    i18n.setLanguage('zh-CN');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(i18n.setLanguage('bogus')).toBe('zh-CN');
  });

  it('keeps every catalog language in sync with the base key set', () => {
    const baseKeys = Object.keys(CORE_MESSAGES['zh-CN']).sort();
    expect(Object.keys(CORE_MESSAGES['zh-TW']).sort()).toEqual(baseKeys);
    expect(Object.keys(CORE_MESSAGES['en-US']).sort()).toEqual(baseKeys);
  });

  it('keeps placeholders aligned across the three core catalogs', () => {
    const placeholders = (value: string) =>
      (value.match(/\{[a-zA-Z0-9_]+\}/g) ?? []).slice().sort();
    for (const key of Object.keys(CORE_MESSAGES['zh-CN'])) {
      expect(
        placeholders(CORE_MESSAGES['zh-TW'][key as keyof (typeof CORE_MESSAGES)['zh-TW']]),
      ).toEqual(placeholders(CORE_MESSAGES['zh-CN'][key as keyof (typeof CORE_MESSAGES)['zh-CN']]));
      expect(
        placeholders(CORE_MESSAGES['en-US'][key as keyof (typeof CORE_MESSAGES)['en-US']]),
      ).toEqual(placeholders(CORE_MESSAGES['zh-CN'][key as keyof (typeof CORE_MESSAGES)['zh-CN']]));
    }
  });
});

describe('foundation/i18n missing keys', () => {
  afterEach(() => {
    takeMissingKeyReports();
  });

  it('falls back to the default language and records a fallback-lang report', () => {
    const catalog = {
      'zh-CN': { 'sample.key': '简体原文' },
      'zh-TW': {},
      'en-US': { 'sample.key': 'English copy' },
    } as unknown as MessageCatalog;

    expect(translate(catalog, 'zh-TW', 'sample.key' as never)).toBe('简体原文');
    const reports = takeMissingKeyReports();
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      lang: 'zh-TW',
      key: 'sample.key',
      fallback: 'fallback-lang',
    });
  });

  it('returns an empty string instead of the raw key when the key is absent everywhere', () => {
    const catalog = {
      'zh-CN': {},
      'zh-TW': {},
      'en-US': {},
    } as unknown as MessageCatalog;

    expect(translate(catalog, 'en-US', 'never.seen' as never)).toBe('');
    const reports = takeMissingKeyReports();
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ lang: 'en-US', key: 'never.seen', fallback: 'absent' });
  });

  it('delivers missing-key reports to subscribers and clears the snapshot', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeMissingKey(listener);
    translate(CORE_MESSAGES, 'en-US', 'never.seen' as never);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ fallback: 'absent', key: 'never.seen' }),
    );
    unsubscribe();
    expect(takeMissingKeyReports()).toHaveLength(1);
    expect(takeMissingKeyReports()).toHaveLength(0);
  });

  it('keeps the shared singleton translating absent keys to a safe fallback', () => {
    expect(i18n.t('never.seen' as never)).toBe('');
    expect(takeMissingKeyReports()).toHaveLength(1);
  });
});

describe('foundation/theme-base and tokens', () => {
  it('resolves theme mode and builds theme bases', () => {
    expect(resolveThemeMode('system', 'dark')).toBe('dark');
    expect(resolveThemeMode('light', 'dark')).toBe('light');
    expect(resolveThemeMode('dark', 'light')).toBe('dark');
    expect(normalizeThemeAccent('nope')).toBe('blue');
    expect(normalizeThemeAccent('teal')).toBe('teal');
    expect(normalizeThemeAccent('youtube')).toBe('red');
    const light = createThemeBase('light');
    expect(light.colors.primary).toBe(LIGHT_COLORS.primary);
    expect(light.colors.onPrimary).toBe(LIGHT_COLORS.onPrimary);
    expect(light.colors.onOverlay).toBe('#FFFFFF');
    expect(light.dark).toBe(false);
    const dark = createThemeBase('dark', 'rose');
    expect(dark.colors.primary).toBe('#F27BA6');
    expect(dark.colors.onPrimary).toBe('#0B0B0D');
    expect(dark.colors.onOverlay).toBe('#FFFFFF');
    expect(dark.colors.background).toBe(DARK_COLORS.background);
    expect(dark.accent).toBe('rose');
    expect(light.radius).toBe(RADIUS);
    expect(light.spacing).toBe(SPACING);
  });

  it('derives the shell primary from the selected accent in both modes', () => {
    const accents = ['blue', 'violet', 'red', 'amber', 'teal', 'rose', 'olive', 'cocoa'] as const;
    for (const accent of accents) {
      const light = createThemeBase('light', accent);
      const dark = createThemeBase('dark', accent);
      expect(light.accent).toBe(accent);
      expect(dark.accent).toBe(accent);
      // 中性背景色不随强调色变化
      expect(light.colors.background).toBe(LIGHT_COLORS.background);
      expect(dark.colors.background).toBe(DARK_COLORS.background);
    }
    // 非默认强调色必须与默认青蓝主色不同
    expect(createThemeBase('light', 'violet').colors.primary).not.toBe(LIGHT_COLORS.primary);
    expect(createThemeBase('dark', 'violet').colors.primary).not.toBe(DARK_COLORS.primary);
  });

  it('exposes spacing scale helper', () => {
    expect(space(2)).toBe(8);
    expect(space(0)).toBe(0);
  });
});
