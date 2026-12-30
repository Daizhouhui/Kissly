import {
  DEFAULT_SETTINGS,
  LISTENING_ORIGINAL_MODE_VALUES,
  LISTENING_TRANSLATION_MODE_VALUES,
  SUBTITLE_COLOR_VALUES,
  SUBTITLE_EDGE_STYLE_VALUES,
  SUBTITLE_FONT_VALUES,
  SUBTITLE_MODE_VALUES,
  SUBTITLE_SCROLL_MODE_VALUES,
  SUBTITLE_SENTENCE_MODE_VALUES,
  SUBTITLE_WEIGHT_VALUES,
} from '@/src/core/settings';
import type { SubtitlePrefs } from '@/src/core/settings';
import {
  subtitleChoiceLabel,
  subtitleChoiceOptions,
  subtitleChoicePatch,
  subtitleChoiceTitle,
  subtitleChoiceValue,
  type SubtitleChoiceKind,
} from './subtitleChoices';

const t = (key: string) => key;

const subtitle: SubtitlePrefs = {
  ...DEFAULT_SETTINGS.subtitle,
};

const KINDS: SubtitleChoiceKind[] = [
  'mode',
  'originalFont',
  'translationFont',
  'originalWeight',
  'translationWeight',
  'originalColor',
  'translationColor',
  'edgeStyle',
  'scrollMode',
  'sentenceMode',
  'listeningOriginalMode',
  'listeningTranslationMode',
];

const WHITELISTS: Record<Exclude<SubtitleChoiceKind, null>, readonly string[]> = {
  mode: SUBTITLE_MODE_VALUES,
  originalFont: SUBTITLE_FONT_VALUES,
  translationFont: SUBTITLE_FONT_VALUES,
  originalWeight: SUBTITLE_WEIGHT_VALUES,
  translationWeight: SUBTITLE_WEIGHT_VALUES,
  originalColor: SUBTITLE_COLOR_VALUES,
  translationColor: SUBTITLE_COLOR_VALUES,
  edgeStyle: SUBTITLE_EDGE_STYLE_VALUES,
  scrollMode: SUBTITLE_SCROLL_MODE_VALUES,
  sentenceMode: SUBTITLE_SENTENCE_MODE_VALUES,
  listeningOriginalMode: LISTENING_ORIGINAL_MODE_VALUES,
  listeningTranslationMode: LISTENING_TRANSLATION_MODE_VALUES,
};

describe('subtitleChoices', () => {
  it('every option value belongs to the contract whitelist and includes the current value', () => {
    for (const kind of KINDS) {
      const options = subtitleChoiceOptions(kind, t);
      const allowed = WHITELISTS[kind as Exclude<SubtitleChoiceKind, null>];
      expect(options.map((option) => option.value).sort()).toEqual([...allowed].sort());
      expect(options.some((option) => option.value === subtitleChoiceValue(kind, subtitle))).toBe(
        true,
      );
    }
  });

  it('resolves a non-empty title and label for every choice kind', () => {
    for (const kind of KINDS) {
      expect(subtitleChoiceTitle(kind, t).length).toBeGreaterThan(0);
      expect(subtitleChoiceLabel(kind, subtitle, t).length).toBeGreaterThan(0);
    }
  });

  it('marks font fallbacks from the contract matrix; dual-platform fonts have no fallback note', () => {
    const fontOptions = subtitleChoiceOptions('originalFont', t);
    const byValue = new Map(fontOptions.map((option) => [option.value, option]));

    expect(byValue.get('default')?.description).toBeUndefined();
    expect(byValue.get('serif')?.description).toBeUndefined();
    expect(byValue.get('rounded')?.description).toBe('settings.fontFallbackSans');
    expect(byValue.get('geometric')?.description).toBe('settings.fontFallbackSans');
    expect(byValue.get('kai')?.description).toBe('settings.fontFallbackSerif');
  });

  it('maps the selected value to the matching subtitle patch', () => {
    expect(subtitleChoicePatch('mode', 'original')).toEqual({ mode: 'original' });
    expect(subtitleChoicePatch('originalFont', 'serif')).toEqual({ originalFont: 'serif' });
    expect(subtitleChoicePatch('translationWeight', 'heavy')).toEqual({
      translationWeight: 'heavy',
    });
    expect(subtitleChoicePatch('originalColor', 'yellow')).toEqual({ originalColor: 'yellow' });
    expect(subtitleChoicePatch('edgeStyle', 'shadow')).toEqual({ edgeStyle: 'shadow' });
    expect(subtitleChoicePatch('scrollMode', 'page')).toEqual({ scrollMode: 'page' });
    expect(subtitleChoicePatch('sentenceMode', 'ai')).toEqual({ sentenceMode: 'ai' });
    expect(subtitleChoicePatch('listeningOriginalMode', 'always')).toEqual({
      listeningOriginalMode: 'always',
    });
    expect(subtitleChoicePatch('listeningTranslationMode', 'together')).toEqual({
      listeningTranslationMode: 'together',
    });
  });

  it('falls an unknown scroll mode back to top', () => {
    expect(subtitleChoicePatch('scrollMode', 'unknown')).toEqual({ scrollMode: 'top' });
  });

  it('produces no patch when there is no active chooser', () => {
    expect(subtitleChoicePatch(null, 'anything')).toBeNull();
  });
});
