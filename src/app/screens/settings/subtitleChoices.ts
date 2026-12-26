import type {
  SubtitleColorId,
  SubtitleFont,
  SubtitleMode,
  SubtitlePrefs,
  SubtitleWeight,
} from '@/src/core/settings';
import type { I18nHook } from '@/src/app/i18n/useI18n';

export type SubtitleChoiceKind =
  | 'mode'
  | 'originalFont'
  | 'translationFont'
  | 'originalWeight'
  | 'translationWeight'
  | 'originalColor'
  | 'translationColor'
  | 'scrollMode'
  | 'sentenceMode'
  | 'listeningOriginalMode'
  | 'listeningTranslationMode'
  | null;

export type SubtitleChoiceOption = { value: string; label: string };

export function subtitleChoiceOptions(
  kind: SubtitleChoiceKind,
  t: I18nHook['t'],
): SubtitleChoiceOption[] {
  switch (kind) {
    case 'mode':
      return [
        { value: 'bilingual', label: t('settings.modeBilingual') },
        { value: 'original', label: t('settings.modeOriginal') },
        { value: 'translation', label: t('settings.modeTranslation') },
      ];
    case 'originalFont':
    case 'translationFont':
      return [
        { value: 'default', label: t('settings.fontDefault') },
        { value: 'rounded', label: t('settings.fontRounded') },
        { value: 'serif', label: t('settings.fontSerif') },
        { value: 'geometric', label: t('settings.fontGeometric') },
        { value: 'kai', label: t('settings.fontKai') },
      ];
    case 'originalWeight':
    case 'translationWeight':
      return [
        { value: 'regular', label: t('settings.weightRegular') },
        { value: 'normal', label: t('settings.weightNormal') },
        { value: 'medium', label: t('settings.weightMedium') },
        { value: 'bold', label: t('settings.weightBold') },
        { value: 'heavy', label: t('settings.weightHeavy') },
      ];
    case 'originalColor':
    case 'translationColor':
      return [
        { value: 'auto', label: t('settings.colorAuto') },
        { value: 'white', label: t('settings.colorWhite') },
        { value: 'yellow', label: t('settings.colorYellow') },
        { value: 'mint', label: t('settings.colorMint') },
        { value: 'cyan', label: t('settings.colorCyan') },
        { value: 'pink', label: t('settings.colorPink') },
      ];
    case 'scrollMode':
      return [
        { value: 'top', label: t('settings.scrollTop') },
        { value: 'page', label: t('settings.scrollPage') },
      ];
    case 'sentenceMode':
      return [
        { value: 'smart', label: t('settings.sentenceSmart') },
        { value: 'whole', label: t('settings.sentenceWhole') },
        { value: 'ai', label: t('settings.sentenceAi') },
      ];
    case 'listeningOriginalMode':
      return [
        { value: 'after', label: t('settings.listeningAfter') },
        { value: 'always', label: t('settings.listeningAlways') },
        { value: 'tap', label: t('settings.listeningTap') },
      ];
    case 'listeningTranslationMode':
      return [
        { value: 'always', label: t('settings.listeningAlways') },
        { value: 'together', label: t('settings.listeningTogether') },
        { value: 'tap', label: t('settings.listeningTap') },
      ];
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
