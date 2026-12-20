import { DEFAULT_SETTINGS, TARGET_LANGUAGES } from './defaults';
import { normalizeInterfaceLang } from './i18n';
import { normalizeRequestTimeoutMs } from './requestTimeout';
import { normalizeCustomSubtitleTemplates } from './subtitleTemplates';
import {
  normalizeAutoFreeOrder,
  normalizeAutoPaidOrder,
} from './translate/autoOrder';
import {
  normalizeOpenAiProfileId,
  normalizeOpenAiProfiles,
} from './translate/openaiProfiles';
import type { Settings } from './types';

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function numberInRange(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
  integer = false
): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const clamped = Math.min(max, Math.max(min, parsed));
  return integer ? Math.round(clamped) : clamped;
}

function languageOf(value: unknown, fallback: string): string {
  if (value === 'auto') return 'auto';
  return TARGET_LANGUAGES.some((item) => item.code === value)
    ? String(value)
    : fallback;
}

/** 兼容旧的 bottom/top 存档，并归一化到 0（顶部）~ 1（底部）的连续位置。 */
export function normalizeLandscapePosition(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(1, Math.max(0, value));
  }
  if (value === 'top') return 0;
  if (value === 'bottom') return 1;
  return DEFAULT_SETTINGS.subtitle.landscapePosition;
}

/**
 * `deepseek-chat` was the old default and is deprecated by the DeepSeek API;
 * only replace it when the user never picked a custom model.
 */
function deepseekModelOf(value: unknown): string {
  const model = typeof value === 'string' ? value.trim() : '';
  if (!model || model === 'deepseek-chat') {
    return DEFAULT_SETTINGS.deepseekModel;
  }
  return model;
}

export function normalizeSettings(settings: Settings): Settings {
  const openaiProfiles = normalizeOpenAiProfiles(
    settings.openaiProfiles,
    settings.openaiBaseUrl,
    settings.openaiModel
  );
  const openaiProfileId = normalizeOpenAiProfileId(
    settings.openaiProfileId,
    openaiProfiles
  );
  const activeOpenAi =
    openaiProfiles.find((profile) => profile.id === openaiProfileId) ??
    openaiProfiles[0];
  const subtitle = settings.subtitle;
  const legacyPosition = (
    subtitle as (typeof subtitle & { position?: unknown }) | undefined
  )?.position;
  const subtitleBase = { ...subtitle };
  delete (subtitleBase as typeof subtitle & { position?: unknown }).position;
  delete (subtitleBase as typeof subtitle & { originalTiming?: unknown }).originalTiming;
  const rawLandscapePosition =
    legacyPosition !== undefined ? legacyPosition : subtitle?.landscapePosition;
  return {
    ...settings,
    sourceLang: languageOf(settings.sourceLang, DEFAULT_SETTINGS.sourceLang),
    targetLang: languageOf(settings.targetLang, DEFAULT_SETTINGS.targetLang),
    learningLang: TARGET_LANGUAGES.some(
      (item) => item.code === settings.learningLang
    )
      ? settings.learningLang
      : DEFAULT_SETTINGS.learningLang,
    provider: oneOf(
      settings.provider,
      [
        'auto',
        'system',
        'microsoft',
        'google',
        'google2',
        'deepseek',
        'siliconflow',
        'openrouter',
        'openai',
      ] as const,
      DEFAULT_SETTINGS.provider
    ),
    autoFreeOrder: normalizeAutoFreeOrder(settings.autoFreeOrder),
    autoPaidOrder: normalizeAutoPaidOrder(settings.autoPaidOrder),
    titleTranslationMode: oneOf(
      settings.titleTranslationMode,
      ['none', 'bilingual', 'translation'] as const,
      DEFAULT_SETTINGS.titleTranslationMode
    ),
    defaultTab: oneOf(
      settings.defaultTab,
      ['video', 'podcast', 'learning'] as const,
      DEFAULT_SETTINGS.defaultTab
    ),
    discoverLayout: oneOf(
      settings.discoverLayout,
      ['list', 'grid', 'large'] as const,
      DEFAULT_SETTINGS.discoverLayout
    ),
    theme: oneOf(
      settings.theme,
      ['system', 'light', 'dark'] as const,
      DEFAULT_SETTINGS.theme
    ),
    themeAccent: oneOf(
      settings.themeAccent,
      [
        'youtube',
        'sage',
        'violet',
        'blue',
        'teal',
        'orange',
        'rose',
        'green',
        'plum',
        'sky',
        'gold',
        'coral',
        'matcha',
        'cocoa',
        'indigo',
      ] as const,
      DEFAULT_SETTINGS.themeAccent
    ),
    bgStyle: oneOf(
      settings.bgStyle,
      ['subtle', 'soft', 'tinted'] as const,
      DEFAULT_SETTINGS.bgStyle
    ),
    speechRate: numberInRange(settings.speechRate, 0.5, 2, DEFAULT_SETTINGS.speechRate),
    speechPitch: numberInRange(settings.speechPitch, 0.5, 2, DEFAULT_SETTINGS.speechPitch),
    speechAccent: oneOf(
      settings.speechAccent,
      ['en-US', 'en-GB'] as const,
      DEFAULT_SETTINGS.speechAccent
    ),
    requestTimeoutMs: normalizeRequestTimeoutMs(settings.requestTimeoutMs),
    updateUsePreview: settings.updateUsePreview === true,
    wordAiDetailConfirmed: settings.wordAiDetailConfirmed === true,
    paidFallbackConfirmed: settings.paidFallbackConfirmed === true,
    deepseekModel: deepseekModelOf(settings.deepseekModel),
    // Only a real `true` turns thinking on; corrupted strings fall back to off.
    deepseekThinking: settings.deepseekThinking === true,
    showExplainerCopy: settings.showExplainerCopy === true,
    showChannelNickname: settings.showChannelNickname === true,
    showTranslationBadge: settings.showTranslationBadge === true,
    interfaceLang: normalizeInterfaceLang(settings.interfaceLang),
    karaokeHighlight: settings.karaokeHighlight !== false,
    vocabularyHighlight: settings.vocabularyHighlight !== false,
    playerGestures: settings.playerGestures !== false,
    dailyWordGoal: numberInRange(
      settings.dailyWordGoal,
      1,
      100,
      DEFAULT_SETTINGS.dailyWordGoal,
      true
    ),
    dailySentenceGoal: numberInRange(
      settings.dailySentenceGoal,
      1,
      50,
      DEFAULT_SETTINGS.dailySentenceGoal,
      true
    ),
    dailyReminderEnabled: settings.dailyReminderEnabled === true,
    dailyReminderTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(
      String(settings.dailyReminderTime ?? '')
    )
      ? String(settings.dailyReminderTime)
      : DEFAULT_SETTINGS.dailyReminderTime,
    siliconflowModel:
      settings.siliconflowModel || DEFAULT_SETTINGS.siliconflowModel,
    openrouterModel:
      settings.openrouterModel || DEFAULT_SETTINGS.openrouterModel,
    customSubtitleTemplates: normalizeCustomSubtitleTemplates(
      settings.customSubtitleTemplates
    ),
    subtitle: {
      ...subtitleBase,
      fontSize: numberInRange(
        subtitle?.fontSize,
        16,
        28,
        DEFAULT_SETTINGS.subtitle.fontSize,
        true
      ),
      listeningFontSize: numberInRange(
        subtitle?.listeningFontSize,
        16,
        28,
        DEFAULT_SETTINGS.subtitle.listeningFontSize,
        true
      ),
      landscapeFontSize: numberInRange(
        subtitle?.landscapeFontSize,
        14,
        32,
        DEFAULT_SETTINGS.subtitle.landscapeFontSize,
        true
      ),
      mode: oneOf(
        subtitle?.mode,
        ['bilingual', 'original', 'translation'] as const,
        DEFAULT_SETTINGS.subtitle.mode
      ),
      landscapePosition: normalizeLandscapePosition(rawLandscapePosition),
      backgroundOpacity: numberInRange(
        subtitle?.backgroundOpacity,
        0,
        1,
        DEFAULT_SETTINGS.subtitle.backgroundOpacity
      ),
      scrollMode: oneOf(
        subtitle?.scrollMode,
        ['top', 'page'] as const,
        DEFAULT_SETTINGS.subtitle.scrollMode
      ),
      sentenceMode: oneOf(
        subtitle?.sentenceMode,
        ['smart', 'whole', 'ai'] as const,
        DEFAULT_SETTINGS.subtitle.sentenceMode
      ),
      originalFont: oneOf(
        subtitle?.originalFont,
        ['default', 'rounded', 'serif', 'geometric', 'kai'] as const,
        DEFAULT_SETTINGS.subtitle.originalFont
      ),
      translationFont: oneOf(
        subtitle?.translationFont,
        ['default', 'rounded', 'serif', 'geometric', 'kai'] as const,
        DEFAULT_SETTINGS.subtitle.translationFont
      ),
      originalWeight: oneOf(
        subtitle?.originalWeight,
        ['regular', 'normal', 'medium', 'bold', 'heavy'] as const,
        DEFAULT_SETTINGS.subtitle.originalWeight
      ),
      translationWeight: oneOf(
        subtitle?.translationWeight,
        ['regular', 'normal', 'medium', 'bold', 'heavy'] as const,
        DEFAULT_SETTINGS.subtitle.translationWeight
      ),
      originalColor: oneOf(
        subtitle?.originalColor,
        ['auto', 'white', 'yellow', 'mint', 'cyan', 'pink'] as const,
        DEFAULT_SETTINGS.subtitle.originalColor
      ),
      translationColor: oneOf(
        subtitle?.translationColor,
        ['auto', 'white', 'yellow', 'mint', 'cyan', 'pink'] as const,
        DEFAULT_SETTINGS.subtitle.translationColor
      ),
      listeningOriginalMode: oneOf(
        subtitle?.listeningOriginalMode,
        ['after', 'always', 'tap'] as const,
        DEFAULT_SETTINGS.subtitle.listeningOriginalMode
      ),
      listeningTranslationMode: oneOf(
        subtitle?.listeningTranslationMode,
        ['always', 'together', 'tap'] as const,
        DEFAULT_SETTINGS.subtitle.listeningTranslationMode
      ),
      repeatCount: numberInRange(
        subtitle?.repeatCount,
        1,
        20,
        DEFAULT_SETTINGS.subtitle.repeatCount,
        true
      ),
      repeatInterval: numberInRange(
        subtitle?.repeatInterval,
        0,
        10,
        DEFAULT_SETTINGS.subtitle.repeatInterval
      ),
    },
    openaiProfiles,
    openaiProfileId,
    // Translation and cache code read the legacy flat fields. Keep them as a
    // mirror of the active profile so old callers and old caches still work.
    openaiBaseUrl: activeOpenAi?.baseUrl ?? settings.openaiBaseUrl,
    openaiModel: activeOpenAi?.model ?? settings.openaiModel,
  };
}
