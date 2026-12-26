import { DEFAULT_SETTINGS } from '@/src/core/settings';
import { t } from '@/src/app/i18n/i18nFacade';
import {
  subtitleChoiceLabel,
  subtitleChoiceOptions,
  subtitleChoicePatch,
  subtitleChoiceTitle,
  subtitleChoiceValue,
  type SubtitleChoiceKind,
} from './subtitleChoices';

const KINDS: SubtitleChoiceKind[] = [
  'mode',
  'originalFont',
  'translationFont',
  'originalWeight',
  'translationWeight',
  'originalColor',
  'translationColor',
  'scrollMode',
  'sentenceMode',
  'listeningOriginalMode',
  'listeningTranslationMode',
];

describe('subtitleChoices', () => {
  it('offers options for every choice kind and includes the current value', () => {
    for (const kind of KINDS) {
      const options = subtitleChoiceOptions(kind, t);
      expect(options.length).toBeGreaterThan(1);
      const current = subtitleChoiceValue(kind, DEFAULT_SETTINGS.subtitle);
      expect(options.some((option) => option.value === current)).toBe(true);
      expect(subtitleChoiceLabel(kind, DEFAULT_SETTINGS.subtitle, t)).not.toBe('');
      expect(subtitleChoiceTitle(kind, t)).not.toBe('');
    }
  });

  it('maps each choice to a subtitle patch', () => {
    expect(subtitleChoicePatch('mode', 'original')).toEqual({ mode: 'original' });
    expect(subtitleChoicePatch('originalFont', 'serif')).toEqual({ originalFont: 'serif' });
    expect(subtitleChoicePatch('scrollMode', 'page')).toEqual({ scrollMode: 'page' });
    expect(subtitleChoicePatch('scrollMode', 'unknown')).toEqual({ scrollMode: 'top' });
    expect(subtitleChoicePatch(null, 'x')).toBeNull();
  });
});
