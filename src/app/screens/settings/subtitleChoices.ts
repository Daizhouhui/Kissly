import {
  LISTENING_ORIGINAL_MODE_VALUES,
  LISTENING_TRANSLATION_MODE_VALUES,
  SUBTITLE_COLOR_VALUES,
  SUBTITLE_EDGE_STYLE_VALUES,
  SUBTITLE_FONT_MATRIX,
  SUBTITLE_FONT_VALUES,
  SUBTITLE_MODE_VALUES,
  SUBTITLE_SCROLL_MODE_VALUES,
  SUBTITLE_SENTENCE_MODE_VALUES,
  SUBTITLE_WEIGHT_VALUES,
  type SubtitleColorId,
  type SubtitleEdgeStyle,
  type SubtitleFont,
  type SubtitleMode,
  type SubtitlePrefs,
  type SubtitleWeight,
} from '@/src/core/settings';
import type { I18nHook } from '@/src/app/i18n/useI18n';
import type { AppKey } from '@/src/app/i18n/i18nFacade';

export type SubtitleChoiceKind =
  | 'mode'
  | 'originalFont'
  | 'translationFont'
  | 'originalWeight'
  | 'translationWeight'
  | 'originalColor'
  | 'translationColor'
  | 'edgeStyle'
  | 'scrollMode'
  | 'sentenceMode'
  | 'listeningOriginalMode'
  | 'listeningTranslationMode'
  | null;

export type SubtitleChoiceOption = { value: string; label: string; description?: string };

const FONT_LABEL_KEYS: Record<SubtitleFont, AppKey> = {
  default: 'settings.fontDefault',
  rounded: 'settings.fontRounded',
  serif: 'settings.fontSerif',
  geometric: 'settings.fontGeometric',
  kai: 'settings.fontKai',
};

const WEIGHT_LABEL_KEYS: Record<SubtitleWeight, AppKey> = {
  regular: 'settings.weightRegular',
  normal: 'settings.weightNormal',
  medium: 'settings.weightMedium',
  bold: 'settings.weightBold',
  heavy: 'settings.weightHeavy',
};

const COLOR_LABEL_KEYS: Record<SubtitleColorId, AppKey> = {
  auto: 'settings.colorAuto',
  white: 'settings.colorWhite',
  yellow: 'settings.colorYellow',
  mint: 'settings.colorMint',
  cyan: 'settings.colorCyan',
  pink: 'settings.colorPink',
};

const EDGE_STYLE_LABEL_KEYS: Record<SubtitleEdgeStyle, AppKey> = {
  none: 'settings.edgeStyleNone',
  shadow: 'settings.edgeStyleShadow',
};

/**
 * 按契约字体矩阵标注回退：双端都无独立系统字体的项显示回退族说明，
 * 不伪装成真实生效；部分可用（如楷体 Android 回退衬线）同样标注。
 */
function fontDescription(font: SubtitleFont, t: I18nHook['t']): string | undefined {
  const entry = SUBTITLE_FONT_MATRIX[font];
  if (entry.available.ios && entry.available.android) return undefined;
  return entry.fallback === 'serif'
    ? t('settings.fontFallbackSerif')
    : t('settings.fontFallbackSans');
}

export function subtitleChoiceOptions(
  kind: SubtitleChoiceKind,
  t: I18nHook['t'],
): SubtitleChoiceOption[] {
  switch (kind) {
    case 'mode':
      return SUBTITLE_MODE_VALUES.map((mode) => ({
        value: mode,
        label: t(
          mode === 'bilingual'
            ? 'settings.modeBilingual'
            : mode === 'original'
              ? 'settings.modeOriginal'
              : 'settings.modeTranslation',
        ),
      }));
    case 'originalFont':
    case 'translationFont':
      return SUBTITLE_FONT_VALUES.map((font) => ({
        value: font,
        label: t(FONT_LABEL_KEYS[font]),
        description: fontDescription(font, t),
      }));
    case 'originalWeight':
    case 'translationWeight':
      return SUBTITLE_WEIGHT_VALUES.map((weight) => ({
        value: weight,
        label: t(WEIGHT_LABEL_KEYS[weight]),
      }));
    case 'originalColor':
    case 'translationColor':
      return SUBTITLE_COLOR_VALUES.map((color) => ({
        value: color,
        label: t(COLOR_LABEL_KEYS[color]),
      }));
    case 'edgeStyle':
      return SUBTITLE_EDGE_STYLE_VALUES.map((edge) => ({
        value: edge,
        label: t(EDGE_STYLE_LABEL_KEYS[edge]),
      }));
    case 'scrollMode':
      return SUBTITLE_SCROLL_MODE_VALUES.map((mode) => ({
        value: mode,
        label: t(mode === 'top' ? 'settings.scrollTop' : 'settings.scrollPage'),
      }));
    case 'sentenceMode':
      return SUBTITLE_SENTENCE_MODE_VALUES.map((mode) => ({
        value: mode,
        label: t(
          mode === 'smart'
            ? 'settings.sentenceSmart'
            : mode === 'whole'
              ? 'settings.sentenceWhole'
              : 'settings.sentenceAi',
        ),
      }));
    case 'listeningOriginalMode':
      return LISTENING_ORIGINAL_MODE_VALUES.map((mode) => ({
        value: mode,
        label: t(
          mode === 'after'
            ? 'settings.listeningAfter'
            : mode === 'always'
              ? 'settings.listeningAlways'
              : 'settings.listeningTap',
        ),
      }));
    case 'listeningTranslationMode':
      return LISTENING_TRANSLATION_MODE_VALUES.map((mode) => ({
        value: mode,
        label: t(
          mode === 'always'
            ? 'settings.listeningAlways'
            : mode === 'together'
              ? 'settings.listeningTogether'
              : 'settings.listeningTap',
        ),
      }));
    default:
      return [];
  }
}

export function subtitleChoiceValue(kind: SubtitleChoiceKind, subtitle: SubtitlePrefs): string {
  switch (kind) {
    case 'mode':
      return subtitle.mode;
    case 'originalFont':
      return subtitle.originalFont;
    case 'translationFont':
      return subtitle.translationFont;
    case 'originalWeight':
      return subtitle.originalWeight;
    case 'translationWeight':
      return subtitle.translationWeight;
    case 'originalColor':
      return subtitle.originalColor;
    case 'translationColor':
      return subtitle.translationColor;
    case 'edgeStyle':
      return subtitle.edgeStyle;
    case 'scrollMode':
      return subtitle.scrollMode;
    case 'sentenceMode':
      return subtitle.sentenceMode;
    case 'listeningOriginalMode':
      return subtitle.listeningOriginalMode;
    case 'listeningTranslationMode':
      return subtitle.listeningTranslationMode;
    default:
      return '';
  }
}

export function subtitleChoiceTitle(kind: SubtitleChoiceKind, t: I18nHook['t']): string {
  switch (kind) {
    case 'mode':
      return t('settings.subtitleMode');
    case 'originalFont':
      return t('settings.originalFont');
    case 'translationFont':
      return t('settings.translationFont');
    case 'originalWeight':
      return t('settings.originalWeight');
    case 'translationWeight':
      return t('settings.translationWeight');
    case 'originalColor':
      return t('settings.originalColor');
    case 'translationColor':
      return t('settings.translationColor');
    case 'edgeStyle':
      return t('settings.edgeStyle');
    case 'scrollMode':
      return t('settings.scrollMode');
    case 'sentenceMode':
      return t('settings.sentenceMode');
    case 'listeningOriginalMode':
      return t('settings.listeningOriginalMode');
    case 'listeningTranslationMode':
      return t('settings.listeningTranslationMode');
    default:
      return '';
  }
}

export function subtitleChoiceLabel(
  kind: SubtitleChoiceKind,
  subtitle: SubtitlePrefs,
  t: I18nHook['t'],
): string {
  const value = subtitleChoiceValue(kind, subtitle);
  return subtitleChoiceOptions(kind, t).find((option) => option.value === value)?.label ?? value;
}

export function subtitleChoicePatch(
  kind: SubtitleChoiceKind,
  value: string,
): Partial<SubtitlePrefs> | null {
  switch (kind) {
    case 'mode':
      return { mode: value as SubtitleMode };
    case 'originalFont':
      return { originalFont: value as SubtitleFont };
    case 'translationFont':
      return { translationFont: value as SubtitleFont };
    case 'originalWeight':
      return { originalWeight: value as SubtitleWeight };
    case 'translationWeight':
      return { translationWeight: value as SubtitleWeight };
    case 'originalColor':
      return { originalColor: value as SubtitleColorId };
    case 'translationColor':
      return { translationColor: value as SubtitleColorId };
    case 'edgeStyle':
      return { edgeStyle: value as SubtitleEdgeStyle };
    case 'scrollMode':
      return { scrollMode: value === 'page' ? 'page' : 'top' };
    case 'sentenceMode':
      return { sentenceMode: value as SubtitlePrefs['sentenceMode'] };
    case 'listeningOriginalMode':
      return { listeningOriginalMode: value as SubtitlePrefs['listeningOriginalMode'] };
    case 'listeningTranslationMode':
      return { listeningTranslationMode: value as SubtitlePrefs['listeningTranslationMode'] };
    default:
      return null;
  }
}
