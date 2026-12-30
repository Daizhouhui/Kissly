import { i18n, normalizeInterfaceLang } from '../foundation/i18n';
import { normalizeThemeAccent } from '../foundation/theme-base';
import {
  AUTO_FREE_PROVIDERS,
  AUTO_PAID_PROVIDERS,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_OPENAI_PROFILE_ID,
  DEFAULT_REQUEST_TIMEOUT_MS,
  DEFAULT_SETTINGS,
  MAX_CUSTOM_SUBTITLE_TEMPLATES,
  MAX_REQUEST_TIMEOUT_MS,
  MIN_REQUEST_TIMEOUT_MS,
  PLAYER_QUALITY_PREF_VALUES,
  PROVIDER_IDS,
  TARGET_LANGUAGES,
} from './defaults';
import {
  clampSubtitleRange,
  LISTENING_ORIGINAL_MODE_VALUES,
  LISTENING_TRANSLATION_MODE_VALUES,
  normalizeSubtitleEnum,
  SUBTITLE_COLOR_VALUES,
  SUBTITLE_EDGE_STYLE_VALUES,
  SUBTITLE_FONT_VALUES,
  SUBTITLE_MODE_VALUES,
  SUBTITLE_SCROLL_MODE_VALUES,
  SUBTITLE_SENTENCE_MODE_VALUES,
  SUBTITLE_WEIGHT_VALUES,
} from './subtitleAppearance';
import type {
  AutoFreeProviderId,
  AutoPaidProviderId,
  OpenAiProfile,
  PlayerQualityPref,
  Settings,
  SubtitleCustomTemplate,
  SubtitleStylePatch,
} from './types';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function numberInRange(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
  integer = false,
): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const clamped = Math.min(max, Math.max(min, parsed));
  return integer ? Math.round(clamped) : clamped;
}

function languageOf(value: unknown, fallback: string): string {
  if (value === 'auto') return 'auto';
  return TARGET_LANGUAGES.some((item) => item.code === value) ? String(value) : fallback;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function uniqueValid<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: readonly T[],
): T[] {
  const source = Array.isArray(value) ? value : fallback;
  const allowedSet = new Set<string>(allowed);
  const result: T[] = [];
  for (const item of source) {
    if (typeof item !== 'string' || !allowedSet.has(item)) continue;
    if (!result.includes(item as T)) result.push(item as T);
  }
  for (const item of allowed) {
    if (!result.includes(item)) result.push(item);
  }
  return result;
}

export function normalizeAutoFreeOrder(value: unknown): AutoFreeProviderId[] {
  return uniqueValid(value, AUTO_FREE_PROVIDERS, AUTO_FREE_PROVIDERS);
}

export function normalizeAutoPaidOrder(value: unknown): AutoPaidProviderId[] {
  const result = uniqueValid(value, AUTO_PAID_PROVIDERS, AUTO_PAID_PROVIDERS);
  if (Array.isArray(value) && !value.includes('openrouter')) {
    const routerIndex = result.indexOf('openrouter');
    const openaiIndex = result.indexOf('openai');
    if (openaiIndex >= 0 && routerIndex > openaiIndex) {
      result.splice(routerIndex, 1);
      result.splice(openaiIndex, 0, 'openrouter');
    }
  }
  return result;
}

function safeProfileId(value: unknown, index: number): string {
  const raw =
    typeof value === 'string'
      ? value
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '')
      : '';
  return raw || `openai-profile-${index + 1}`;
}

function cleanProfile(value: unknown, index: number): OpenAiProfile {
  const raw = asRecord(value);
  const baseUrl =
    typeof raw.baseUrl === 'string' && raw.baseUrl.trim()
      ? raw.baseUrl.trim()
      : DEFAULT_OPENAI_BASE_URL;
  const model =
    typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim() : DEFAULT_OPENAI_MODEL;
  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim()
      : index === 0
        ? i18n.t('settings.openaiProfile.default')
        : i18n.t('settings.openaiProfile.numbered', { index: index + 1 });
  return {
    id: safeProfileId(raw.id, index),
    name,
    baseUrl,
    model,
  };
}

export function normalizeOpenAiProfiles(value: unknown): OpenAiProfile[] {
  const source = Array.isArray(value)
    ? value.filter((item) => item && typeof item === 'object')
    : [];
  const profiles = source.map((item, index) => cleanProfile(item, index));
  if (!profiles.length) {
    return [
      {
        id: DEFAULT_OPENAI_PROFILE_ID,
        name: i18n.t('settings.openaiProfile.default'),
        baseUrl: DEFAULT_OPENAI_BASE_URL,
        model: DEFAULT_OPENAI_MODEL,
      },
    ];
  }
  const used = new Set<string>();
  for (const profile of profiles) {
    let id = profile.id;
    let suffix = 2;
    while (used.has(id)) {
      id = `${profile.id}-${suffix}`;
      suffix += 1;
    }
    profile.id = id;
    used.add(id);
  }
  return profiles;
}

export function normalizeOpenAiProfileId(value: unknown, profiles: OpenAiProfile[]): string {
  if (typeof value === 'string' && profiles.some((profile) => profile.id === value)) {
    return value;
  }
  return profiles[0]?.id ?? DEFAULT_OPENAI_PROFILE_ID;
}

export function normalizeLandscapePosition(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return clampSubtitleRange(
      'landscapePosition',
      value,
      DEFAULT_SETTINGS.subtitle.landscapePosition,
    );
  }
  return DEFAULT_SETTINGS.subtitle.landscapePosition;
}

export function normalizePlayerQualityPref(value: unknown): PlayerQualityPref {
  return oneOf(value, PLAYER_QUALITY_PREF_VALUES, DEFAULT_SETTINGS.playerQualityPref);
}

export function normalizeRequestTimeoutMs(value: unknown): number {
  const parsed =
    typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : Number.NaN;
  if (!Number.isFinite(parsed)) return DEFAULT_REQUEST_TIMEOUT_MS;
  return Math.min(MAX_REQUEST_TIMEOUT_MS, Math.max(MIN_REQUEST_TIMEOUT_MS, parsed));
}

function normalizeSubtitleStylePatch(value: unknown): SubtitleStylePatch {
  const raw = asRecord(value);
  const fallback = DEFAULT_SETTINGS.subtitle;
  return {
    fontSize: clampSubtitleRange('fontSize', raw.fontSize, fallback.fontSize),
    landscapeFontSize: clampSubtitleRange(
      'landscapeFontSize',
      raw.landscapeFontSize,
      fallback.landscapeFontSize,
    ),
    mode: normalizeSubtitleEnum(raw.mode, SUBTITLE_MODE_VALUES, fallback.mode),
    backgroundOpacity: clampSubtitleRange(
      'backgroundOpacity',
      raw.backgroundOpacity,
      fallback.backgroundOpacity,
    ),
    originalFont: normalizeSubtitleEnum(
      raw.originalFont,
      SUBTITLE_FONT_VALUES,
      fallback.originalFont,
    ),
    translationFont: normalizeSubtitleEnum(
      raw.translationFont,
      SUBTITLE_FONT_VALUES,
      fallback.translationFont,
    ),
    originalWeight: normalizeSubtitleEnum(
      raw.originalWeight,
      SUBTITLE_WEIGHT_VALUES,
      fallback.originalWeight,
    ),
    translationWeight: normalizeSubtitleEnum(
      raw.translationWeight,
      SUBTITLE_WEIGHT_VALUES,
      fallback.translationWeight,
    ),
    landscapePosition: normalizeLandscapePosition(raw.landscapePosition),
    originalColor: normalizeSubtitleEnum(
      raw.originalColor,
      SUBTITLE_COLOR_VALUES,
      fallback.originalColor,
    ),
    translationColor: normalizeSubtitleEnum(
      raw.translationColor,
      SUBTITLE_COLOR_VALUES,
      fallback.translationColor,
    ),
    edgeStyle: normalizeSubtitleEnum(raw.edgeStyle, SUBTITLE_EDGE_STYLE_VALUES, fallback.edgeStyle),
  };
}

export function normalizeCustomSubtitleTemplates(value: unknown): SubtitleCustomTemplate[] {
  if (!Array.isArray(value)) return [];
  const result: SubtitleCustomTemplate[] = [];
  const seenIds = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    if (result.length >= MAX_CUSTOM_SUBTITLE_TEMPLATES) break;
    const item = value[index];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    let id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 40) : '';
    if (!id || seenIds.has(id)) {
      id = `custom-${index + 1}`;
      let suffix = 2;
      while (seenIds.has(id)) {
        id = `custom-${index + 1}-${suffix}`;
        suffix += 1;
      }
    }
    seenIds.add(id);
    let name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 24) : '';
    if (!name) name = i18n.t('settings.subtitleTemplate.custom', { index: result.length + 1 });
    result.push({
      id,
      name,
      patch: normalizeSubtitleStylePatch(raw.patch),
    });
  }
  return result;
}

function normalizeSubtitle(value: unknown): Settings['subtitle'] {
  const raw = asRecord(value);
  const fallback = DEFAULT_SETTINGS.subtitle;
  return {
    fontSize: clampSubtitleRange('fontSize', raw.fontSize, fallback.fontSize),
    listeningFontSize: clampSubtitleRange(
      'listeningFontSize',
      raw.listeningFontSize,
      fallback.listeningFontSize,
    ),
    landscapeFontSize: clampSubtitleRange(
      'landscapeFontSize',
      raw.landscapeFontSize,
      fallback.landscapeFontSize,
    ),
    mode: normalizeSubtitleEnum(raw.mode, SUBTITLE_MODE_VALUES, fallback.mode),
    landscapePosition: normalizeLandscapePosition(raw.landscapePosition),
    backgroundOpacity: clampSubtitleRange(
      'backgroundOpacity',
      raw.backgroundOpacity,
      fallback.backgroundOpacity,
    ),
    showOnVideo: boolOr(raw.showOnVideo, fallback.showOnVideo),
    transcript: boolOr(raw.transcript, fallback.transcript),
    scrollMode: normalizeSubtitleEnum(
      raw.scrollMode,
      SUBTITLE_SCROLL_MODE_VALUES,
      fallback.scrollMode,
    ),
    sentenceMode: normalizeSubtitleEnum(
      raw.sentenceMode,
      SUBTITLE_SENTENCE_MODE_VALUES,
      fallback.sentenceMode,
    ),
    originalFont: normalizeSubtitleEnum(
      raw.originalFont,
      SUBTITLE_FONT_VALUES,
      fallback.originalFont,
    ),
    translationFont: normalizeSubtitleEnum(
      raw.translationFont,
      SUBTITLE_FONT_VALUES,
      fallback.translationFont,
    ),
    originalWeight: normalizeSubtitleEnum(
      raw.originalWeight,
      SUBTITLE_WEIGHT_VALUES,
      fallback.originalWeight,
    ),
    translationWeight: normalizeSubtitleEnum(
      raw.translationWeight,
      SUBTITLE_WEIGHT_VALUES,
      fallback.translationWeight,
    ),
    originalColor: normalizeSubtitleEnum(
      raw.originalColor,
      SUBTITLE_COLOR_VALUES,
      fallback.originalColor,
    ),
    translationColor: normalizeSubtitleEnum(
      raw.translationColor,
      SUBTITLE_COLOR_VALUES,
      fallback.translationColor,
    ),
    edgeStyle: normalizeSubtitleEnum(raw.edgeStyle, SUBTITLE_EDGE_STYLE_VALUES, fallback.edgeStyle),
    autoNext: boolOr(raw.autoNext, fallback.autoNext),
    hideVideo: boolOr(raw.hideVideo, fallback.hideVideo),
    hideTitle: boolOr(raw.hideTitle, fallback.hideTitle),
    repeatCount: clampSubtitleRange('repeatCount', raw.repeatCount, fallback.repeatCount),
    repeatInterval: clampSubtitleRange(
      'repeatInterval',
      raw.repeatInterval,
      fallback.repeatInterval,
    ),
    listeningOriginalMode: normalizeSubtitleEnum(
      raw.listeningOriginalMode,
      LISTENING_ORIGINAL_MODE_VALUES,
      fallback.listeningOriginalMode,
    ),
    listeningTranslationMode: normalizeSubtitleEnum(
      raw.listeningTranslationMode,
      LISTENING_TRANSLATION_MODE_VALUES,
      fallback.listeningTranslationMode,
    ),
  };
}

function normalizeWebdav(value: unknown): Settings['webdav'] {
  const raw = asRecord(value);
  const fallback = DEFAULT_SETTINGS.webdav;
  return {
    url: typeof raw.url === 'string' ? raw.url : fallback.url,
    username: typeof raw.username === 'string' ? raw.username : fallback.username,
    password: typeof raw.password === 'string' ? raw.password : fallback.password,
    enabled: boolOr(raw.enabled, fallback.enabled),
    folder: typeof raw.folder === 'string' ? raw.folder : fallback.folder,
  };
}

export function normalizeSettings(input: unknown): Settings {
  const raw = asRecord(input);
  const openaiProfiles = normalizeOpenAiProfiles(raw.openaiProfiles);
  const openaiProfileId = normalizeOpenAiProfileId(raw.openaiProfileId, openaiProfiles);
  const deepseekModel =
    typeof raw.deepseekModel === 'string' && raw.deepseekModel.trim()
      ? raw.deepseekModel.trim()
      : DEFAULT_SETTINGS.deepseekModel;
  return {
    sourceLang: languageOf(raw.sourceLang, DEFAULT_SETTINGS.sourceLang),
    targetLang: languageOf(raw.targetLang, DEFAULT_SETTINGS.targetLang),
    learningLang: TARGET_LANGUAGES.some((item) => item.code === raw.learningLang)
      ? String(raw.learningLang)
      : DEFAULT_SETTINGS.learningLang,
    interfaceLang: normalizeInterfaceLang(raw.interfaceLang),
    provider: oneOf(raw.provider, PROVIDER_IDS, DEFAULT_SETTINGS.provider),
    autoFallbackDeepSeek: boolOr(raw.autoFallbackDeepSeek, DEFAULT_SETTINGS.autoFallbackDeepSeek),
    autoFreeOrder: normalizeAutoFreeOrder(raw.autoFreeOrder),
    autoPaidOrder: normalizeAutoPaidOrder(raw.autoPaidOrder),
    translateTitles: boolOr(raw.translateTitles, DEFAULT_SETTINGS.translateTitles),
    titleTranslationMode: oneOf(
      raw.titleTranslationMode,
      ['none', 'bilingual', 'translation'] as const,
      DEFAULT_SETTINGS.titleTranslationMode,
    ),
    defaultTab: oneOf(
      raw.defaultTab,
      ['video', 'podcast', 'learning'] as const,
      DEFAULT_SETTINGS.defaultTab,
    ),
    discoverLayout: oneOf(
      raw.discoverLayout,
      ['list', 'grid', 'large'] as const,
      DEFAULT_SETTINGS.discoverLayout,
    ),
    theme: oneOf(raw.theme, ['system', 'light', 'dark'] as const, DEFAULT_SETTINGS.theme),
    themeAccent: normalizeThemeAccent(raw.themeAccent),
    bgStyle: oneOf(raw.bgStyle, ['subtle', 'soft', 'tinted'] as const, DEFAULT_SETTINGS.bgStyle),
    keepAwake: boolOr(raw.keepAwake, DEFAULT_SETTINGS.keepAwake),
    speechRate: numberInRange(raw.speechRate, 0.5, 2, DEFAULT_SETTINGS.speechRate),
    speechPitch: numberInRange(raw.speechPitch, 0.5, 2, DEFAULT_SETTINGS.speechPitch),
    speechAccent: oneOf(
      raw.speechAccent,
      ['en-US', 'en-GB'] as const,
      DEFAULT_SETTINGS.speechAccent,
    ),
    playerQualityPref: normalizePlayerQualityPref(raw.playerQualityPref),
    designVersion: numberInRange(
      raw.designVersion,
      0,
      Number.MAX_SAFE_INTEGER,
      DEFAULT_SETTINGS.designVersion,
      true,
    ),
    updateUsePreview: raw.updateUsePreview === true,
    showExplainerCopy: raw.showExplainerCopy === true,
    showChannelNickname: raw.showChannelNickname === true,
    showTranslationBadge: raw.showTranslationBadge === true,
    karaokeHighlight: raw.karaokeHighlight !== false,
    vocabularyHighlight: raw.vocabularyHighlight !== false,
    playerGestures: raw.playerGestures !== false,
    dailyWordGoal: numberInRange(raw.dailyWordGoal, 1, 100, DEFAULT_SETTINGS.dailyWordGoal, true),
    dailySentenceGoal: numberInRange(
      raw.dailySentenceGoal,
      1,
      50,
      DEFAULT_SETTINGS.dailySentenceGoal,
      true,
    ),
    dailyReminderEnabled: raw.dailyReminderEnabled === true,
    dailyReminderTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw.dailyReminderTime ?? ''))
      ? String(raw.dailyReminderTime)
      : DEFAULT_SETTINGS.dailyReminderTime,
    subtitle: normalizeSubtitle(raw.subtitle),
    customSubtitleTemplates: normalizeCustomSubtitleTemplates(raw.customSubtitleTemplates),
    webdav: normalizeWebdav(raw.webdav),
    deepseekModel,
    deepseekThinking: raw.deepseekThinking === true,
    siliconflowModel: textOr(raw.siliconflowModel, DEFAULT_SETTINGS.siliconflowModel),
    openrouterModel: textOr(raw.openrouterModel, DEFAULT_SETTINGS.openrouterModel),
    openaiProfiles,
    openaiProfileId,
    requestTimeoutMs: normalizeRequestTimeoutMs(raw.requestTimeoutMs),
    wordAiDetailConfirmed: raw.wordAiDetailConfirmed === true,
    paidFallbackConfirmed: raw.paidFallbackConfirmed === true,
  };
}
