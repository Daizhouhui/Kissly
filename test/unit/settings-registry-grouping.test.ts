import { CORE_MESSAGES } from '../../src/core/foundation/i18n';
import {
  DEFAULT_SETTINGS,
  resettableSettingKeys,
  searchSettings,
  selectSettingsSections,
  SETTINGS_DESCRIPTOR_MAP,
} from '../../src/core/settings';

describe('settings registry semantic grouping', () => {
  it('groups speech settings under voice and display toggles under appearance', () => {
    expect(SETTINGS_DESCRIPTOR_MAP.speechRate.section).toBe('voice');
    expect(SETTINGS_DESCRIPTOR_MAP.speechPitch.section).toBe('voice');
    expect(SETTINGS_DESCRIPTOR_MAP.speechAccent.section).toBe('voice');
    expect(SETTINGS_DESCRIPTOR_MAP.showTranslationBadge.section).toBe('appearance');
    expect(SETTINGS_DESCRIPTOR_MAP.showExplainerCopy.section).toBe('appearance');
    expect(SETTINGS_DESCRIPTOR_MAP.showChannelNickname.section).toBe('appearance');
    expect(SETTINGS_DESCRIPTOR_MAP.playerQualityPref.section).toBe('playback');
  });

  it('exposes the voice section with a resolvable label in every language', () => {
    for (const lang of ['zh-CN', 'zh-TW', 'en-US'] as const) {
      expect(CORE_MESSAGES[lang]['settings.section.voice']).toBeTruthy();
    }
    const sections = selectSettingsSections(DEFAULT_SETTINGS);
    const voice = sections.find((section) => section.section === 'voice');
    expect(voice?.labelKey).toBe('settings.section.voice');
    expect(voice?.items.map((item) => item.descriptor.key)).toEqual([
      'speechRate',
      'speechPitch',
      'speechAccent',
    ]);
    const appearance = sections.find((section) => section.section === 'appearance');
    expect(appearance?.items.map((item) => item.descriptor.key)).toEqual(
      expect.arrayContaining([
        'theme',
        'themeAccent',
        'bgStyle',
        'showExplainerCopy',
        'showChannelNickname',
        'showTranslationBadge',
      ]),
    );
    const playback = sections.find((section) => section.section === 'playback');
    expect(playback?.items.map((item) => item.descriptor.key)).toEqual(
      expect.arrayContaining(['keepAwake', 'playerGestures', 'playerQualityPref']),
    );
    expect(playback?.items.map((item) => item.descriptor.key)).not.toContain('speechRate');
  });

  it('keeps search and reset behavior driven by the registry', () => {
    expect(searchSettings('speech').map((item) => item.key)).toEqual(
      expect.arrayContaining(['speechRate', 'speechPitch', 'speechAccent']),
    );
    expect(searchSettings('quality').some((item) => item.key === 'playerQualityPref')).toBe(true);
    const resettable = resettableSettingKeys();
    for (const key of [
      'speechRate',
      'speechPitch',
      'speechAccent',
      'showTranslationBadge',
      'showExplainerCopy',
      'showChannelNickname',
      'playerQualityPref',
    ] as const) {
      expect(resettable).toContain(key);
    }
  });
});
