import type { TranslationKey } from '../foundation/i18n';
import type { SettingsKey } from './types';

export type SettingSection =
  | 'general'
  | 'languages'
  | 'translation'
  | 'subtitle'
  | 'appearance'
  | 'playback'
  | 'voice'
  | 'learning'
  | 'sync'
  | 'advanced'
  | 'internal';

export type SettingKind =
  'string' | 'number' | 'boolean' | 'enum' | 'string-list' | 'object' | 'object-list';

export type SettingDescriptor = {
  key: SettingsKey;
  kind: SettingKind;
  section: SettingSection;
  sync: boolean;
  reset: boolean;
  searchable: boolean;
  sensitive?: boolean;
  labelKey: TranslationKey;
  keywords?: readonly string[];
};

export const SETTINGS_REGISTRY: readonly SettingDescriptor[] = [
  {
    key: 'sourceLang',
    kind: 'string',
    section: 'languages',
    sync: true,
    reset: true,
    searchable: true,
    labelKey: 'settings.sourceLang.label',
    keywords: ['source', 'original'],
  },
  {
    key: 'targetLang',
    kind: 'string',
    section: 'languages',
    sync: true,
    reset: true,
    searchable: true,
    labelKey: 'settings.targetLang.label',
    keywords: ['target', 'translation'],
  },
  {
    key: 'learningLang',
    kind: 'string',
    section: 'languages',
    sync: true,
    reset: true,
    searchable: true,
    labelKey: 'settings.learningLang.label',
    keywords: ['learning', 'study'],
  },
  {
    key: 'interfaceLang',
    kind: 'enum',
    section: 'languages',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.interfaceLang.label',
    keywords: ['interface', 'language'],
  },
  {
    key: 'provider',
    kind: 'enum',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.provider.label',
    keywords: ['engine', 'translation'],
  },
  {
    key: 'autoFallbackDeepSeek',
    kind: 'boolean',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.autoFallbackDeepSeek.label',
    keywords: ['fallback', 'paid'],
  },
  {
    key: 'autoFreeOrder',
    kind: 'string-list',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.autoFreeOrder.label',
    keywords: ['engine', 'order'],
  },
  {
    key: 'autoPaidOrder',
    kind: 'string-list',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.autoPaidOrder.label',
    keywords: ['paid', 'order'],
  },
  {
    key: 'translateTitles',
    kind: 'boolean',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.translateTitles.label',
    keywords: ['title'],
  },
  {
    key: 'titleTranslationMode',
    kind: 'enum',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.titleTranslationMode.label',
    keywords: ['title'],
  },
  {
    key: 'defaultTab',
    kind: 'enum',
    section: 'general',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.defaultTab.label',
    keywords: ['tab', 'home'],
  },
  {
    key: 'discoverLayout',
    kind: 'enum',
    section: 'general',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.discoverLayout.label',
    keywords: ['layout', 'grid'],
  },
  {
    key: 'theme',
    kind: 'enum',
    section: 'appearance',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.theme.label',
    keywords: ['dark', 'light'],
  },
  {
    key: 'themeAccent',
    kind: 'enum',
    section: 'appearance',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.themeAccent.label',
    keywords: ['color', 'accent'],
  },
  {
    key: 'bgStyle',
    kind: 'enum',
    section: 'appearance',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.bgStyle.label',
    keywords: ['background'],
  },
  {
    key: 'keepAwake',
    kind: 'boolean',
    section: 'playback',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.keepAwake.label',
    keywords: ['screen', 'awake'],
  },
  {
    key: 'speechRate',
    kind: 'number',
    section: 'voice',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.speechRate.label',
    keywords: ['tts', 'speed'],
  },
  {
    key: 'speechPitch',
    kind: 'number',
    section: 'voice',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.speechPitch.label',
    keywords: ['tts', 'pitch'],
  },
  {
    key: 'speechAccent',
    kind: 'enum',
    section: 'voice',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.speechAccent.label',
    keywords: ['tts', 'accent'],
  },
  {
    key: 'playerQualityPref',
    kind: 'enum',
    section: 'playback',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.playerQualityPref.label',
    keywords: ['quality', 'video', 'resolution'],
  },
  {
    key: 'designVersion',
    kind: 'number',
    section: 'internal',
    sync: false,
    reset: false,
    searchable: false,
    labelKey: 'settings.designVersion.label',
  },
  {
    key: 'updateUsePreview',
    kind: 'boolean',
    section: 'advanced',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.updateUsePreview.label',
    keywords: ['update', 'preview'],
  },
  {
    key: 'showExplainerCopy',
    kind: 'boolean',
    section: 'appearance',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.showExplainerCopy.label',
    keywords: ['copy', 'hint'],
  },
  {
    key: 'showChannelNickname',
    kind: 'boolean',
    section: 'appearance',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.showChannelNickname.label',
    keywords: ['channel', 'nickname'],
  },
  {
    key: 'showTranslationBadge',
    kind: 'boolean',
    section: 'appearance',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.showTranslationBadge.label',
    keywords: ['badge', 'engine'],
  },
  {
    key: 'karaokeHighlight',
    kind: 'boolean',
    section: 'subtitle',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.karaokeHighlight.label',
    keywords: ['highlight', 'word'],
  },
  {
    key: 'vocabularyHighlight',
    kind: 'boolean',
    section: 'subtitle',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.vocabularyHighlight.label',
    keywords: ['vocabulary', 'highlight'],
  },
  {
    key: 'playerGestures',
    kind: 'boolean',
    section: 'playback',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.playerGestures.label',
    keywords: ['gesture', 'player'],
  },
  {
    key: 'dailyWordGoal',
    kind: 'number',
    section: 'learning',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.dailyWordGoal.label',
    keywords: ['goal', 'words'],
  },
  {
    key: 'dailySentenceGoal',
    kind: 'number',
    section: 'learning',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.dailySentenceGoal.label',
    keywords: ['goal', 'sentences'],
  },
  {
    key: 'dailyReminderEnabled',
    kind: 'boolean',
    section: 'learning',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.dailyReminderEnabled.label',
    keywords: ['reminder', 'notification'],
  },
  {
    key: 'dailyReminderTime',
    kind: 'string',
    section: 'learning',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.dailyReminderTime.label',
    keywords: ['reminder', 'time'],
  },
  {
    key: 'subtitle',
    kind: 'object',
    section: 'subtitle',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.subtitle.label',
    keywords: ['subtitle', 'style', 'font'],
  },
  {
    key: 'customSubtitleTemplates',
    kind: 'object-list',
    section: 'subtitle',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.customSubtitleTemplates.label',
    keywords: ['template', 'subtitle'],
  },
  {
    key: 'webdav',
    kind: 'object',
    section: 'sync',
    sync: false,
    reset: false,
    searchable: true,
    sensitive: true,
    labelKey: 'settings.webdav.label',
    keywords: ['webdav', 'sync'],
  },
  {
    key: 'deepseekModel',
    kind: 'string',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.deepseekModel.label',
    keywords: ['deepseek', 'model'],
  },
  {
    key: 'deepseekThinking',
    kind: 'boolean',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.deepseekThinking.label',
    keywords: ['deepseek', 'thinking'],
  },
  {
    key: 'siliconflowModel',
    kind: 'string',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.siliconflowModel.label',
    keywords: ['siliconflow', 'model'],
  },
  {
    key: 'openrouterModel',
    kind: 'string',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.openrouterModel.label',
    keywords: ['openrouter', 'model'],
  },
  {
    key: 'openaiProfiles',
    kind: 'object-list',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.openaiProfiles.label',
    keywords: ['openai', 'endpoint'],
  },
  {
    key: 'openaiProfileId',
    kind: 'string',
    section: 'translation',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.openaiProfileId.label',
    keywords: ['openai', 'profile'],
  },
  {
    key: 'requestTimeoutMs',
    kind: 'number',
    section: 'advanced',
    sync: false,
    reset: true,
    searchable: true,
    labelKey: 'settings.requestTimeoutMs.label',
    keywords: ['timeout', 'request'],
  },
  {
    key: 'wordAiDetailConfirmed',
    kind: 'boolean',
    section: 'internal',
    sync: false,
    reset: false,
    searchable: false,
    labelKey: 'settings.wordAiDetailConfirmed.label',
  },
  {
    key: 'paidFallbackConfirmed',
    kind: 'boolean',
    section: 'internal',
    sync: false,
    reset: false,
    searchable: false,
    labelKey: 'settings.paidFallbackConfirmed.label',
  },
];

export const SETTINGS_DESCRIPTOR_MAP: Readonly<Record<SettingsKey, SettingDescriptor>> =
  Object.fromEntries(SETTINGS_REGISTRY.map((descriptor) => [descriptor.key, descriptor])) as Record<
    SettingsKey,
    SettingDescriptor
  >;

export function getSettingDescriptor(key: SettingsKey): SettingDescriptor {
  return SETTINGS_DESCRIPTOR_MAP[key];
}

export function syncedSettingKeys(): SettingsKey[] {
  return SETTINGS_REGISTRY.filter((item) => item.sync).map((item) => item.key);
}

export function resettableSettingKeys(): SettingsKey[] {
  return SETTINGS_REGISTRY.filter((item) => item.reset).map((item) => item.key);
}

export function searchableSettingDescriptors(): SettingDescriptor[] {
  return SETTINGS_REGISTRY.filter((item) => item.searchable);
}

export type SettingsSearchResult = {
  key: SettingsKey;
  labelKey: TranslationKey;
  score: number;
};

export function searchSettings(
  query: string,
  labels: Partial<Record<TranslationKey, string>> = {},
): SettingsSearchResult[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return searchableSettingDescriptors().map((descriptor) => ({
      key: descriptor.key,
      labelKey: descriptor.labelKey,
      score: 0,
    }));
  }
  const results: SettingsSearchResult[] = [];
  for (const descriptor of searchableSettingDescriptors()) {
    const label = (labels[descriptor.labelKey] ?? '').toLowerCase();
    const haystack = [
      descriptor.key.toLowerCase(),
      label,
      ...(descriptor.keywords ?? []).map((word) => word.toLowerCase()),
    ];
    let score = 0;
    for (const field of haystack) {
      if (field === needle) score = Math.max(score, 100);
      else if (field.startsWith(needle)) score = Math.max(score, 60);
      else if (field.includes(needle)) score = Math.max(score, 30);
    }
    if (score > 0) {
      results.push({ key: descriptor.key, labelKey: descriptor.labelKey, score });
    }
  }
  return results.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
}
