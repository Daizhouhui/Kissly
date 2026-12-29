import { INTERFACE_LANGUAGES } from '@/src/core/foundation';
import {
  DEFAULT_SETTINGS,
  TARGET_LANGUAGES,
  targetLanguageLabel,
  type Settings,
} from '@/src/core/settings';
import {
  formatSettingValue,
  interfaceLanguageLabel,
  languageLabel,
  providerLabel,
} from './formatSettingValue';
import { settingsRouteFor } from './settingsRoutes';

const t = (key: string, vars?: Record<string, string | number>) =>
  vars ? `${key}:${JSON.stringify(vars)}` : key;

describe('formatSettingValue', () => {
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    sourceLang: 'en',
    targetLang: 'zh-CN',
    learningLang: 'ja',
    interfaceLang: 'en-US',
    provider: 'deepseek',
    theme: 'dark',
    themeAccent: 'teal',
    bgStyle: 'tinted',
    titleTranslationMode: 'bilingual',
    translateTitles: true,
    defaultTab: 'learning',
    discoverLayout: 'grid',
    speechAccent: 'en-GB',
    requestTimeoutMs: 30000,
    dailyReminderTime: '07:30',
    webdav: { ...DEFAULT_SETTINGS.webdav, enabled: true },
  };

  it('formats language values', () => {
    const japaneseKey = TARGET_LANGUAGES.find((item) => item.code === 'ja')?.labelKey ?? '';
    const english = INTERFACE_LANGUAGES.find((item) => item.code === 'en-US')?.label ?? '';
    expect(japaneseKey).toBe('lang.native.ja');
    expect(english).not.toBe('');
    expect(languageLabel('ja')).toBe(targetLanguageLabel('ja'));
    expect(languageLabel('xx')).toBe('xx');
    expect(interfaceLanguageLabel('en-US')).toBe(english);
    expect(formatSettingValue('learningLang', settings, t)).toBe(targetLanguageLabel('ja'));
    expect(formatSettingValue('interfaceLang', settings, t)).toBe(english);
  });

  it('formats provider and ordering values', () => {
    expect(providerLabel('deepseek', t)).toBe('settings.providerDeepseek');
    expect(formatSettingValue('provider', settings, t)).toBe('settings.providerDeepseek');
    expect(formatSettingValue('autoFreeOrder', settings, t)).toContain('→');
  });

  it('formats appearance, playback and learning values', () => {
    expect(formatSettingValue('theme', settings, t)).toBe('settings.modeDark');
    expect(formatSettingValue('themeAccent', settings, t)).toBe('settings.accentTeal');
    expect(formatSettingValue('bgStyle', settings, t)).toBe('settings.bgTinted');
    expect(formatSettingValue('defaultTab', settings, t)).toBe('me.tabLearning');
    expect(formatSettingValue('discoverLayout', settings, t)).toBe('feed.layoutGrid');
    expect(formatSettingValue('speechAccent', settings, t)).toBe('settings.accentGb');
    expect(
      formatSettingValue('playerQualityPref', { ...settings, playerQualityPref: 'hd1080' }, t),
    ).toBe('settings.qualityHd1080');
    expect(formatSettingValue('requestTimeoutMs', settings, t)).toBe(
      'settings.timeoutSeconds:{"seconds":30}',
    );
    expect(formatSettingValue('dailyReminderTime', settings, t)).toBe('07:30');
    expect(formatSettingValue('webdav', settings, t)).toBe('me.webdavEnabled');
    expect(formatSettingValue('titleTranslationMode', settings, t)).toBe(
      'me.titleTranslationBilingual',
    );
  });

  it('formats booleans as on/off', () => {
    expect(formatSettingValue('keepAwake', { ...settings, keepAwake: false }, t)).toBe(
      'a11y.switchOff',
    );
    expect(formatSettingValue('keepAwake', { ...settings, keepAwake: true }, t)).toBe(
      'a11y.switchOn',
    );
  });

  it('maps every settings key to a route', () => {
    for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>) {
      expect(settingsRouteFor(key)).toMatch(/^\//);
    }
  });
});
