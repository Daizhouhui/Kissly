import { INTERFACE_LANGUAGES } from '@/src/core/foundation';
import {
  TARGET_LANGUAGES,
  type ProviderId,
  type Settings,
  type SettingsKey,
} from '@/src/core/settings';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import type { Translate } from '@/src/app/format';

const PROVIDER_KEYS: Record<ProviderId, AppKey> = {
  auto: 'settings.providerAuto',
  system: 'settings.providerSystem',
  microsoft: 'settings.providerMicrosoft',
  google: 'settings.providerGoogle',
  google2: 'settings.providerGoogle2',
  deepseek: 'settings.providerDeepseek',
  siliconflow: 'settings.providerSiliconflow',
  openrouter: 'settings.providerOpenrouter',
  openai: 'settings.providerOpenai',
};

const ACCENT_KEYS: Record<Settings['themeAccent'], AppKey> = {
  blue: 'settings.accentBlue',
  violet: 'settings.accentViolet',
  red: 'settings.accentRed',
  amber: 'settings.accentAmber',
  teal: 'settings.accentTeal',
  rose: 'settings.accentRose',
  olive: 'settings.accentOlive',
  cocoa: 'settings.accentCocoa',
};

const BG_KEYS: Record<Settings['bgStyle'], AppKey> = {
  subtle: 'settings.bgSubtle',
  soft: 'settings.bgSoft',
  tinted: 'settings.bgTinted',
};

const QUALITY_KEYS: Record<Settings['playerQualityPref'], AppKey> = {
  auto: 'settings.qualityAuto',
  highres: 'settings.qualityHighres',
  hd2880: 'settings.qualityHd2880',
  hd2160: 'settings.qualityHd2160',
  hd1440: 'settings.qualityHd1440',
  hd1080: 'settings.qualityHd1080',
  hd720: 'settings.qualityHd720',
  large: 'settings.qualityLarge',
  medium: 'settings.qualityMedium',
  small: 'settings.qualitySmall',
  tiny: 'settings.qualityTiny',
};

export function languageLabel(code: string): string {
  return TARGET_LANGUAGES.find((item) => item.code === code)?.label ?? code;
}

export function interfaceLanguageLabel(code: string): string {
  return INTERFACE_LANGUAGES.find((item) => item.code === code)?.label ?? code;
}

export function providerLabel(provider: ProviderId, t: Translate): string {
  return t(PROVIDER_KEYS[provider] ?? 'settings.providerAuto');
}

function onOff(value: boolean, t: Translate): string {
  return value ? t('a11y.switchOn') : t('a11y.switchOff');
}

export function formatSettingValue(key: SettingsKey, settings: Settings, t: Translate): string {
  switch (key) {
    case 'sourceLang':
    case 'targetLang':
    case 'learningLang':
      return languageLabel(settings[key]);
    case 'interfaceLang':
      return interfaceLanguageLabel(settings.interfaceLang);
    case 'provider':
      return providerLabel(settings.provider, t);
    case 'autoFallbackDeepSeek':
      return onOff(settings.autoFallbackDeepSeek, t);
    case 'autoFreeOrder':
      return settings.autoFreeOrder.map((item) => providerLabel(item, t)).join(' → ');
    case 'autoPaidOrder':
      return settings.autoPaidOrder.map((item) => providerLabel(item, t)).join(' → ');
    case 'translateTitles':
      return onOff(settings.translateTitles, t);
    case 'titleTranslationMode': {
      if (!settings.translateTitles || settings.titleTranslationMode === 'none') {
        return t('me.titleTranslationNone');
      }
      return settings.titleTranslationMode === 'bilingual'
        ? t('me.titleTranslationBilingual')
        : t('me.titleTranslationTranslation');
    }
    case 'defaultTab':
      return settings.defaultTab === 'podcast'
        ? t('me.tabPodcast')
        : settings.defaultTab === 'learning'
          ? t('me.tabLearning')
          : t('me.tabVideo');
    case 'discoverLayout':
      return settings.discoverLayout === 'grid'
        ? t('feed.layoutGrid')
        : settings.discoverLayout === 'large'
          ? t('feed.layoutLarge')
          : t('feed.layoutList');
    case 'theme':
      return settings.theme === 'system'
        ? t('settings.modeSystem')
        : settings.theme === 'light'
          ? t('settings.modeLight')
          : t('settings.modeDark');
    case 'themeAccent':
      return t(ACCENT_KEYS[settings.themeAccent]);
    case 'bgStyle':
      return t(BG_KEYS[settings.bgStyle]);
    case 'keepAwake':
      return onOff(settings.keepAwake, t);
    case 'speechRate':
      return `${settings.speechRate.toFixed(2)}x`;
    case 'speechPitch':
      return settings.speechPitch.toFixed(2);
    case 'speechAccent':
      return settings.speechAccent === 'en-GB' ? t('settings.accentGb') : t('settings.accentUs');
    case 'designVersion':
      return String(settings.designVersion);
    case 'updateUsePreview':
      return onOff(settings.updateUsePreview, t);
    case 'showExplainerCopy':
      return onOff(settings.showExplainerCopy, t);
    case 'showChannelNickname':
      return onOff(settings.showChannelNickname, t);
    case 'showTranslationBadge':
      return onOff(settings.showTranslationBadge, t);
    case 'karaokeHighlight':
      return onOff(settings.karaokeHighlight, t);
    case 'vocabularyHighlight':
      return onOff(settings.vocabularyHighlight, t);
    case 'playerGestures':
      return onOff(settings.playerGestures, t);
    case 'playerQualityPref':
      return t(QUALITY_KEYS[settings.playerQualityPref]);
    case 'dailyWordGoal':
      return String(settings.dailyWordGoal);
    case 'dailySentenceGoal':
      return String(settings.dailySentenceGoal);
    case 'dailyReminderEnabled':
      return onOff(settings.dailyReminderEnabled, t);
    case 'dailyReminderTime':
      return settings.dailyReminderTime;
    case 'subtitle':
      return `${settings.subtitle.fontSize} / ${settings.subtitle.listeningFontSize} / ${settings.subtitle.landscapeFontSize}`;
    case 'customSubtitleTemplates':
      return String(settings.customSubtitleTemplates.length);
    case 'webdav':
      return settings.webdav.enabled ? t('me.webdavEnabled') : t('me.webdavDisabled');
    case 'deepseekModel':
      return settings.deepseekModel;
    case 'deepseekThinking':
      return onOff(settings.deepseekThinking, t);
    case 'siliconflowModel':
      return settings.siliconflowModel;
    case 'openrouterModel':
      return settings.openrouterModel;
    case 'openaiProfiles':
      return String(settings.openaiProfiles.length);
    case 'openaiProfileId':
      return (
        settings.openaiProfiles.find((item) => item.id === settings.openaiProfileId)?.name ??
        settings.openaiProfileId
      );
    case 'requestTimeoutMs':
      return t('settings.timeoutSeconds', {
        seconds: Math.round(settings.requestTimeoutMs / 1000),
      });
    case 'wordAiDetailConfirmed':
      return onOff(settings.wordAiDetailConfirmed, t);
    case 'paidFallbackConfirmed':
      return onOff(settings.paidFallbackConfirmed, t);
    default:
      return '';
  }
}
