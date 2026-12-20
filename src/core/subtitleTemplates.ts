import type {
  SubtitleColorId,
  SubtitleCustomTemplate,
  SubtitlePrefs,
  SubtitleStylePatch,
} from './types';

export type { SubtitleStylePatch } from './types';

export type SubtitleTemplateId = 'default' | 'compact' | 'cinema' | 'focus';

export type SubtitleTemplate = {
  id: SubtitleTemplateId;
  name: string;
  description: string;
  patch: SubtitleStylePatch;
};

export const MAX_CUSTOM_SUBTITLE_TEMPLATES = 8;

export const SUBTITLE_COLOR_IDS: readonly SubtitleColorId[] = [
  'auto',
  'white',
  'yellow',
  'mint',
  'cyan',
  'pink',
];

type SubtitleColorTone = {
  /** 浅色主题的竖屏逐句稿 / 精听卡片（浅底） */
  light: string;
  /** 深色主题的竖屏逐句稿 / 精听卡片（深底） */
  dark: string;
  /** 横屏 / 全屏叠加在视频画面上的字幕（深色媒体底） */
  media: string;
};

/**
 * 同一语义色提供三套实际色值：浅底用深色保证对比度，深底与视频叠加用亮色。
 * 所有色值对各自基准背景的对比度均 >= 5.3:1（WCAG AA 正文要求 4.5:1）。
 */
export const SUBTITLE_COLOR_TONES: Record<
  Exclude<SubtitleColorId, 'auto'>,
  SubtitleColorTone
> = {
  white: { light: '#1F2937', dark: '#F8FAFC', media: '#FFFFFF' },
  yellow: { light: '#8A5A00', dark: '#FFD666', media: '#FFD666' },
  mint: { light: '#0B6B4F', dark: '#8EEBC2', media: '#9AF2C8' },
  cyan: { light: '#0A6188', dark: '#86DDFF', media: '#9AE4FF' },
  pink: { light: '#A6265D', dark: '#FFA9CC', media: '#FFB8D4' },
};

/** 设置页色板圆点使用的亮色媒体值；`auto` 为 null。 */
export const SUBTITLE_COLOR_HEX: Record<SubtitleColorId, string | null> = {
  auto: null,
  white: SUBTITLE_COLOR_TONES.white.media,
  yellow: SUBTITLE_COLOR_TONES.yellow.media,
  mint: SUBTITLE_COLOR_TONES.mint.media,
  cyan: SUBTITLE_COLOR_TONES.cyan.media,
  pink: SUBTITLE_COLOR_TONES.pink.media,
};

export type SubtitleColorContext =
  | { surface: 'portrait'; dark: boolean }
  | { surface: 'overlay' };

export const SUBTITLE_STYLE_KEYS: readonly (keyof SubtitleStylePatch)[] = [
  'fontSize',
  'landscapeFontSize',
  'mode',
  'backgroundOpacity',
  'originalFont',
  'translationFont',
  'originalWeight',
  'translationWeight',
  'landscapePosition',
  'originalColor',
  'translationColor',
];

/**
 * Curated one-tap subtitle looks. Applying a template only touches style
 * fields; listening sizes, scroll mode and sentence segmentation stay as-is.
 */
export const SUBTITLE_TEMPLATES: readonly SubtitleTemplate[] = [
  {
    id: 'default',
    name: '默认',
    description: '双语 + 中等字号',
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
    },
  },
  {
    id: 'compact',
    name: '精简',
    description: '小字号 + 轻背景',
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
    },
  },
  {
    id: 'cinema',
    name: '影院',
    description: '大字号 + 高对比',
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
    },
  },
  {
    id: 'focus',
    name: '专注原文',
    description: '仅原文 + 衬线字体',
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
    },
  },
];

export function getSubtitleTemplate(
  id: SubtitleTemplateId
): SubtitleTemplate | undefined {
  return SUBTITLE_TEMPLATES.find((template) => template.id === id);
}

export function matchesSubtitleTemplate(
  subtitles: Pick<SubtitlePrefs, keyof SubtitleStylePatch>,
  template: Pick<SubtitleTemplate, 'patch'>
): boolean {
  return SUBTITLE_STYLE_KEYS.every((key) => {
    const current = subtitles[key];
    const expected = template.patch[key];
    if (typeof expected === 'number' && typeof current === 'number') {
      return Math.abs(current - expected) < 0.001;
    }
    return current === expected;
  });
}

/**
 * Resolve a chosen color for where the text is drawn:
 * - portrait / listening text sits on the app theme surface, so light and dark
 *   themes use different tones of the same hue.
 * - overlay text sits on top of video (always dark media), so the bright media
 *   tone is used in both themes.
 * `auto` and unknown values return undefined so callers keep theme defaults.
 */
export function resolveSubtitleTextColor(
  value: unknown,
  context: SubtitleColorContext
): string | undefined {
  if (typeof value !== 'string' || value === 'auto') return undefined;
  const tone = SUBTITLE_COLOR_TONES[value as Exclude<SubtitleColorId, 'auto'>];
  if (!tone) return undefined;
  if (context.surface === 'overlay') return tone.media;
  return context.dark ? tone.dark : tone.light;
}

/** Color used for the palette swatch on the settings page. */
export function subtitleColorSwatch(
  value: SubtitleColorId,
  dark: boolean
): string | null {
  if (value === 'auto') return null;
  return SUBTITLE_COLOR_TONES[value]?.[dark ? 'dark' : 'light'] ?? null;
}

function clampNumber(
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

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Copy only the style fields used by templates, never listening/navigation state. */
export function pickSubtitleStyle(
  subtitles: Pick<SubtitlePrefs, keyof SubtitleStylePatch>
): SubtitleStylePatch {
  return {
    fontSize: subtitles.fontSize,
    landscapeFontSize: subtitles.landscapeFontSize,
    mode: subtitles.mode,
    backgroundOpacity: subtitles.backgroundOpacity,
    originalFont: subtitles.originalFont,
    translationFont: subtitles.translationFont,
    originalWeight: subtitles.originalWeight,
    translationWeight: subtitles.translationWeight,
    landscapePosition: subtitles.landscapePosition,
    originalColor: subtitles.originalColor,
    translationColor: subtitles.translationColor,
  };
}

/** Validate a stored/imported template patch and fill missing fields from defaults. */
export function normalizeSubtitleStylePatch(value: unknown): SubtitleStylePatch {
  const fallback = SUBTITLE_TEMPLATES[0].patch;
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    fontSize: clampNumber(raw.fontSize, 16, 28, fallback.fontSize, true),
    landscapeFontSize: clampNumber(
      raw.landscapeFontSize,
      14,
      32,
      fallback.landscapeFontSize,
      true
    ),
    mode: oneOf(
      raw.mode,
      ['bilingual', 'original', 'translation'] as const,
      fallback.mode
    ),
    backgroundOpacity: clampNumber(
      raw.backgroundOpacity,
      0,
      1,
      fallback.backgroundOpacity
    ),
    originalFont: oneOf(
      raw.originalFont,
      ['default', 'rounded', 'serif', 'geometric', 'kai'] as const,
      fallback.originalFont
    ),
    translationFont: oneOf(
      raw.translationFont,
      ['default', 'rounded', 'serif', 'geometric', 'kai'] as const,
      fallback.translationFont
    ),
    originalWeight: oneOf(
      raw.originalWeight,
      ['regular', 'normal', 'medium', 'bold', 'heavy'] as const,
      fallback.originalWeight
    ),
    translationWeight: oneOf(
      raw.translationWeight,
      ['regular', 'normal', 'medium', 'bold', 'heavy'] as const,
      fallback.translationWeight
    ),
    landscapePosition: clampNumber(
      raw.landscapePosition,
      0,
      1,
      fallback.landscapePosition
    ),
    originalColor: oneOf(
      raw.originalColor,
      SUBTITLE_COLOR_IDS,
      fallback.originalColor
    ),
    translationColor: oneOf(
      raw.translationColor,
      SUBTITLE_COLOR_IDS,
      fallback.translationColor
    ),
  };
}

/** Keep user-saved templates bounded and free of malformed/imported junk. */
export function normalizeCustomSubtitleTemplates(
  value: unknown
): SubtitleCustomTemplate[] {
  if (!Array.isArray(value)) return [];
  const result: SubtitleCustomTemplate[] = [];
  const seenIds = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    if (result.length >= MAX_CUSTOM_SUBTITLE_TEMPLATES) break;
    const item = value[index];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    let id =
      typeof raw.id === 'string' ? raw.id.trim().slice(0, 40) : '';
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
    if (!name) name = `自定义模板 ${result.length + 1}`;
    result.push({
      id,
      name,
      patch: normalizeSubtitleStylePatch(raw.patch),
    });
  }
  return result;
}