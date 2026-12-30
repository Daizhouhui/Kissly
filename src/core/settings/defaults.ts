import { i18n, type TranslationKey } from '../foundation/i18n';
import type { Settings } from './types';

export const KOOFIR_WEBDAV_URL = 'https://app.koofr.net/dav/Koofr';
export const WEBDAV_FOLDER = 'Kissly';

export const DESIGN_VERSION = 2;

export const DEFAULT_SETTINGS: Settings = {
  sourceLang: 'auto',
  targetLang: 'zh-CN',
  learningLang: 'en',
  interfaceLang: 'zh-CN',
  provider: 'auto',
  autoFallbackDeepSeek: true,
  autoFreeOrder: ['microsoft', 'google', 'google2'],
  autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
  translateTitles: true,
  titleTranslationMode: 'none',
  defaultTab: 'video',
  discoverLayout: 'list',
  theme: 'system',
  themeAccent: 'blue',
  bgStyle: 'soft',
  keepAwake: true,
  speechRate: 0.9,
  speechPitch: 1,
  speechAccent: 'en-US',
  playerQualityPref: 'auto',
  designVersion: DESIGN_VERSION,
  updateUsePreview: false,
  showExplainerCopy: false,
  showChannelNickname: false,
  showTranslationBadge: false,
  karaokeHighlight: true,
  vocabularyHighlight: true,
  playerGestures: true,
  dailyWordGoal: 10,
  dailySentenceGoal: 3,
  dailyReminderEnabled: false,
  dailyReminderTime: '20:00',
  subtitle: {
    fontSize: 20,
    listeningFontSize: 20,
    landscapeFontSize: 24,
    mode: 'bilingual',
    landscapePosition: 1,
    backgroundOpacity: 0.55,
    showOnVideo: true,
    transcript: true,
    scrollMode: 'top',
    sentenceMode: 'smart',
    originalFont: 'default',
    translationFont: 'default',
    originalWeight: 'medium',
    translationWeight: 'normal',
    originalColor: 'auto',
    translationColor: 'auto',
    edgeStyle: 'none',
    autoNext: false,
    hideVideo: false,
    hideTitle: true,
    repeatCount: 2,
    repeatInterval: 1,
    listeningOriginalMode: 'after',
    listeningTranslationMode: 'together',
  },
  customSubtitleTemplates: [],
  webdav: {
    url: KOOFIR_WEBDAV_URL,
    username: '',
    password: '',
    enabled: false,
    folder: WEBDAV_FOLDER,
  },
  deepseekModel: 'deepseek-flash',
  deepseekThinking: false,
  siliconflowModel: 'Qwen/Qwen3.5-9B',
  openrouterModel: 'openai/gpt-4o-mini',
  openaiProfiles: [
    {
      id: 'default',
      name: i18n.t('settings.openaiProfile.default'),
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
    },
  ],
  openaiProfileId: 'default',
  requestTimeoutMs: 20000,
  wordAiDetailConfirmed: false,
  paidFallbackConfirmed: false,
};

export const TARGET_LANGUAGES: ReadonlyArray<{
  code: string;
  labelKey: TranslationKey;
  microsoft: string;
  google: string;
}> = [
  { code: 'zh-CN', labelKey: 'lang.native.zh-CN', microsoft: 'zh-Hans', google: 'zh-CN' },
  { code: 'zh-TW', labelKey: 'lang.native.zh-TW', microsoft: 'zh-Hant', google: 'zh-TW' },
  { code: 'en', labelKey: 'lang.native.en', microsoft: 'en', google: 'en' },
  { code: 'ja', labelKey: 'lang.native.ja', microsoft: 'ja', google: 'ja' },
  { code: 'ko', labelKey: 'lang.native.ko', microsoft: 'ko', google: 'ko' },
  { code: 'es', labelKey: 'lang.native.es', microsoft: 'es', google: 'es' },
  { code: 'fr', labelKey: 'lang.native.fr', microsoft: 'fr', google: 'fr' },
  { code: 'de', labelKey: 'lang.native.de', microsoft: 'de', google: 'de' },
];

/** Resolve a target-language native name through the active interface-language catalog. */
export function targetLanguageLabel(code: string): string {
  const entry = TARGET_LANGUAGES.find((item) => item.code === code);
  return entry ? i18n.t(entry.labelKey) : code;
}

export const AUTO_FREE_PROVIDERS = ['microsoft', 'google', 'google2'] as const;

export const AUTO_PAID_PROVIDERS = ['deepseek', 'siliconflow', 'openrouter', 'openai'] as const;

export const PROVIDER_IDS = [
  'auto',
  'system',
  'microsoft',
  'google',
  'google2',
  'deepseek',
  'siliconflow',
  'openrouter',
  'openai',
] as const;

export const DEFAULT_REQUEST_TIMEOUT_MS = 20000;
export const MIN_REQUEST_TIMEOUT_MS = 5000;
export const MAX_REQUEST_TIMEOUT_MS = 120000;

export const REQUEST_TIMEOUT_OPTIONS = [10000, 20000, 30000, 60000] as const;

export const DEFAULT_OPENAI_PROFILE_ID = 'default';
export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

export const MAX_CUSTOM_SUBTITLE_TEMPLATES = 8;

// 字幕颜色枚举白名单的单一来源在 subtitleAppearance；保留旧导出路径兼容。
export { SUBTITLE_COLOR_VALUES as SUBTITLE_COLOR_IDS } from './subtitleAppearance';

export const PLAYER_QUALITY_PREF_VALUES = [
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
] as const;

export const SETTINGS_SYNCED_KEYS = ['sourceLang', 'targetLang', 'learningLang'] as const;
