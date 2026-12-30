import type {
  ListeningOriginalMode,
  ListeningTranslationMode,
  SentenceMode,
  SubtitleColorId,
  SubtitleEdgeStyle,
  SubtitleFont,
  SubtitleMode,
  SubtitleScrollMode,
  SubtitleStylePatch,
  SubtitleWeight,
} from './types';

/**
 * Subtitle appearance contract — single pure-data / pure-function source for
 * enumerations, range/step specs, weight mapping, the platform font matrix,
 * type metrics rules and built-in presets.
 *
 * This module must stay free of React Native / Expo imports and KV access so
 * it can be unit tested directly. Rendering surfaces and the settings UI read
 * their ranges, enums and mappings from here; normalize derives its clamping
 * and whitelist checks from the same tables.
 */

/** Numeric subtitle appearance setting: accepted range, UI step and integer flag. */
export type SubtitleRangeSpec = {
  min: number;
  max: number;
  /** Canonical UI step (px / opacity fraction). normalize never snaps to step. */
  step: number;
  integer: boolean;
};

/** Numeric weight token accepted by RN Text. Kept on the existing 400–800 scale. */
export type SubtitleFontWeight = '400' | '500' | '600' | '700' | '800';

// --- Enumeration whitelists (single source for normalize and future UI) ---

export const SUBTITLE_MODE_VALUES: readonly SubtitleMode[] = [
  'bilingual',
  'original',
  'translation',
];

export const SUBTITLE_FONT_VALUES: readonly SubtitleFont[] = [
  'default',
  'rounded',
  'serif',
  'geometric',
  'kai',
];

export const SUBTITLE_WEIGHT_VALUES: readonly SubtitleWeight[] = [
  'regular',
  'normal',
  'medium',
  'bold',
  'heavy',
];

export const SUBTITLE_COLOR_VALUES: readonly SubtitleColorId[] = [
  'auto',
  'white',
  'yellow',
  'mint',
  'cyan',
  'pink',
];

export const SUBTITLE_EDGE_STYLE_VALUES: readonly SubtitleEdgeStyle[] = ['none', 'shadow'];

export const SUBTITLE_SCROLL_MODE_VALUES: readonly SubtitleScrollMode[] = ['top', 'page'];

export const SUBTITLE_SENTENCE_MODE_VALUES: readonly SentenceMode[] = ['smart', 'whole', 'ai'];

export const LISTENING_ORIGINAL_MODE_VALUES: readonly ListeningOriginalMode[] = [
  'after',
  'always',
  'tap',
];

export const LISTENING_TRANSLATION_MODE_VALUES: readonly ListeningTranslationMode[] = [
  'always',
  'together',
  'tap',
];

// --- Range / step table ---

export const SUBTITLE_APPEARANCE_RANGES = {
  fontSize: { min: 14, max: 36, step: 1, integer: true },
  listeningFontSize: { min: 16, max: 28, step: 1, integer: true },
  landscapeFontSize: { min: 12, max: 40, step: 1, integer: true },
  backgroundOpacity: { min: 0, max: 1, step: 0.05, integer: false },
  landscapePosition: { min: 0, max: 1, step: 0.05, integer: false },
  repeatCount: { min: 1, max: 20, step: 1, integer: true },
  repeatInterval: { min: 0, max: 10, step: 0.5, integer: false },
} as const satisfies Record<string, SubtitleRangeSpec>;

/** Maximum number of overlay subtitle lines before overflow clipping. */
export const SUBTITLE_OVERLAY_MAX_LINES = 2;

/** Quick font-size tiers per surface; values are clamped by the range table above. */
export type SubtitleFontSizeQuickId = 'small' | 'standard' | 'large' | 'xlarge';

export type SubtitleFontSizeQuickPreset = {
  id: SubtitleFontSizeQuickId;
  value: number;
};

export const SUBTITLE_FONT_SIZE_QUICK_PRESETS: Readonly<{
  portrait: readonly SubtitleFontSizeQuickPreset[];
  landscape: readonly SubtitleFontSizeQuickPreset[];
  listening: readonly SubtitleFontSizeQuickPreset[];
}> = {
  portrait: [
    { id: 'small', value: 16 },
    { id: 'standard', value: 20 },
    { id: 'large', value: 26 },
    { id: 'xlarge', value: 32 },
  ],
  landscape: [
    { id: 'small', value: 16 },
    { id: 'standard', value: 24 },
    { id: 'large', value: 30 },
    { id: 'xlarge', value: 36 },
  ],
  listening: [
    { id: 'small', value: 16 },
    { id: 'standard', value: 20 },
    { id: 'large', value: 24 },
    { id: 'xlarge', value: 28 },
  ],
};

/** Quick repeat-count tiers for the listening-repeat stepper. */
export const SUBTITLE_REPEAT_COUNT_QUICK: readonly number[] = [3, 5, 10];

export type SubtitleRangeField = keyof typeof SUBTITLE_APPEARANCE_RANGES;

/**
 * Clamp a raw numeric value against the contract range. Non-finite input falls
 * back to `fallback`; integer specs round after clamping. Mirrors the legacy
 * normalize `numberInRange` behavior exactly.
 */
export function clampSubtitleRange(
  field: SubtitleRangeField,
  value: unknown,
  fallback: number,
): number {
  const spec = SUBTITLE_APPEARANCE_RANGES[field];
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const clamped = Math.min(spec.max, Math.max(spec.min, parsed));
  return spec.integer ? Math.round(clamped) : clamped;
}

/** Whitelist guard shared by normalize: unknown / non-string values fall back. */
export function normalizeSubtitleEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

// --- Weight mapping (canonical; baseline = legacy subtitleWeights.ts) ---

export const SUBTITLE_WEIGHT_TO_FONT_WEIGHT: Record<SubtitleWeight, SubtitleFontWeight> = {
  regular: '400',
  normal: '500',
  medium: '600',
  bold: '700',
  heavy: '800',
};

export function subtitleFontWeight(weight: SubtitleWeight): SubtitleFontWeight {
  return SUBTITLE_WEIGHT_TO_FONT_WEIGHT[weight] ?? '400';
}

// --- Platform font matrix ---

export type SubtitleFontPlatform = 'ios' | 'android';

export type SubtitleFontEntry = {
  /** Dedicated system family per platform; null means none exists there. */
  ios: string | null;
  android: string | null;
  /** Family group used when the platform entry is null. */
  fallback: 'sans' | 'serif';
  /** Whether a distinct system font actually exists per platform. */
  available: Record<SubtitleFontPlatform, boolean>;
};

/**
 * Availability notes (verified against current Platform.select in player theme;
 * no custom font resources are bundled this round):
 * - rounded / geometric: no system font on either platform, render like sans.
 * - kai: iOS has Kaiti SC; Android has no kai resource and falls back to serif.
 */
export const SUBTITLE_FONT_MATRIX: Record<SubtitleFont, SubtitleFontEntry> = {
  default: {
    ios: null,
    android: null,
    fallback: 'sans',
    available: { ios: true, android: true },
  },
  rounded: {
    ios: null,
    android: null,
    fallback: 'sans',
    available: { ios: false, android: false },
  },
  serif: {
    ios: 'Georgia',
    android: 'serif',
    fallback: 'serif',
    available: { ios: true, android: true },
  },
  geometric: {
    ios: null,
    android: null,
    fallback: 'sans',
    available: { ios: false, android: false },
  },
  kai: {
    ios: 'Kaiti SC',
    android: null,
    fallback: 'serif',
    available: { ios: true, android: false },
  },
};

const FALLBACK_FAMILY: Record<
  'sans' | 'serif',
  Record<SubtitleFontPlatform, string | undefined>
> = {
  sans: { ios: undefined, android: undefined },
  serif: { ios: 'Georgia', android: 'serif' },
};

/** Resolve the RN fontFamily for a font id on a platform; undefined = system sans. */
export function subtitleFontFamily(
  font: SubtitleFont,
  platform: SubtitleFontPlatform,
): string | undefined {
  const entry = SUBTITLE_FONT_MATRIX[font];
  const direct = platform === 'ios' ? entry.ios : entry.android;
  if (direct != null) return direct;
  return FALLBACK_FAMILY[entry.fallback][platform];
}

// --- Type metrics rules (font size / line height formula) ---

export const SUBTITLE_METRICS_RULES = {
  lineHeight: {
    originalFactor: 1.4,
    translationFactor: 1.48,
    originalMinSize: 14,
  },
  translation: {
    portrait: { delta: 3, minSize: 12 },
    landscape: { delta: 5, minSize: 13 },
  },
} as const;

// --- Built-in presets (style patch only; i18n keys stay in the settings UI) ---

export const SUBTITLE_PRESET_IDS = ['default', 'compact', 'cinema', 'focus'] as const;

export type SubtitlePresetId = (typeof SUBTITLE_PRESET_IDS)[number];

export type SubtitleAppearancePreset = {
  id: SubtitlePresetId;
  patch: SubtitleStylePatch;
};

export const SUBTITLE_PRESETS: readonly SubtitleAppearancePreset[] = [
  {
    id: 'default',
    patch: {
      fontSize: 20,
      landscapeFontSize: 24,
      mode: 'bilingual',
      backgroundOpacity: 0.55,
      originalFont: 'default',
      translationFont: 'default',
      originalWeight: 'medium',
      translationWeight: 'normal',
      landscapePosition: 1,
      originalColor: 'auto',
      translationColor: 'auto',
      edgeStyle: 'none',
    },
  },
  {
    id: 'compact',
    patch: {
      fontSize: 18,
      landscapeFontSize: 20,
      mode: 'bilingual',
      backgroundOpacity: 0.3,
      originalFont: 'default',
      translationFont: 'default',
      originalWeight: 'normal',
      translationWeight: 'normal',
      landscapePosition: 1,
      originalColor: 'auto',
      translationColor: 'auto',
      edgeStyle: 'none',
    },
  },
  {
    id: 'cinema',
    patch: {
      fontSize: 22,
      landscapeFontSize: 28,
      mode: 'bilingual',
      backgroundOpacity: 0.25,
      originalFont: 'default',
      translationFont: 'default',
      originalWeight: 'bold',
      translationWeight: 'medium',
      landscapePosition: 0.9,
      originalColor: 'white',
      translationColor: 'yellow',
      edgeStyle: 'shadow',
    },
  },
  {
    id: 'focus',
    patch: {
      fontSize: 20,
      landscapeFontSize: 24,
      mode: 'original',
      backgroundOpacity: 0.15,
      originalFont: 'serif',
      translationFont: 'default',
      originalWeight: 'medium',
      translationWeight: 'regular',
      landscapePosition: 1,
      originalColor: 'auto',
      translationColor: 'auto',
      edgeStyle: 'none',
    },
  },
];
