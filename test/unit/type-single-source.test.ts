import type {
  OpenAiProfile as RootOpenAiProfile,
  Settings as RootSettings,
  SubtitlePrefs as RootSubtitlePrefs,
  ThemeAccent as RootThemeAccent,
  ThemePreference as RootThemePreference,
  WebDavConfig as RootWebDavConfig,
} from '../../src/core/types';
import type {
  OpenAiProfile as SettingsOpenAiProfile,
  Settings as SettingsTypes,
  SubtitlePrefs as SettingsSubtitlePrefs,
  ThemeAccent as SettingsThemeAccent,
  ThemePreference as SettingsThemePreference,
  WebDavConfig as SettingsWebDavConfig,
} from '../../src/core/settings/types';

/**
 * A-23：settings/types.ts 是设置类类型的唯一来源，src/core/types.ts 仅做
 * type-only 再导出。下面的等值断言在类型层强制两边同构；任何字段漂移都会被
 * `tsc --noEmit` 拦下。
 */
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

const settingsMatch: Equals<RootSettings, SettingsTypes> = true;
const webdavMatch: Equals<RootWebDavConfig, SettingsWebDavConfig> = true;
const themePreferenceMatch: Equals<RootThemePreference, SettingsThemePreference> = true;
const themeAccentMatch: Equals<RootThemeAccent, SettingsThemeAccent> = true;
const subtitlePrefsMatch: Equals<RootSubtitlePrefs, SettingsSubtitlePrefs> = true;
const openAiProfileMatch: Equals<RootOpenAiProfile, SettingsOpenAiProfile> = true;

describe('core/types single source (A-23)', () => {
  it('re-exported settings types are isomorphic with the settings source', () => {
    expect({
      settingsMatch,
      webdavMatch,
      themePreferenceMatch,
      themeAccentMatch,
      subtitlePrefsMatch,
      openAiProfileMatch,
    }).toEqual({
      settingsMatch: true,
      webdavMatch: true,
      themePreferenceMatch: true,
      themeAccentMatch: true,
      subtitlePrefsMatch: true,
      openAiProfileMatch: true,
    });
  });
});
