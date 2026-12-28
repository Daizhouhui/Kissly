import type { SubtitlePrefs, SubtitleStylePatch } from '@/src/core/settings';

export type SubtitlePresetId = 'default' | 'compact' | 'cinema' | 'focus';

export type SubtitlePreset = {
  id: SubtitlePresetId;
  nameKey:
    | 'settings.presetDefault'
    | 'settings.presetCompact'
    | 'settings.presetCinema'
    | 'settings.presetFocus';
  descKey:
    | 'settings.presetDefaultDesc'
    | 'settings.presetCompactDesc'
    | 'settings.presetCinemaDesc'
    | 'settings.presetFocusDesc';
  patch: SubtitleStylePatch;
};

export const SUBTITLE_PRESETS: readonly SubtitlePreset[] = [
  {
    id: 'default',
    nameKey: 'settings.presetDefault',
    descKey: 'settings.presetDefaultDesc',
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
    nameKey: 'settings.presetCompact',
    descKey: 'settings.presetCompactDesc',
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
    nameKey: 'settings.presetCinema',
    descKey: 'settings.presetCinemaDesc',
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
    nameKey: 'settings.presetFocus',
    descKey: 'settings.presetFocusDesc',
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

const STYLE_KEYS: ReadonlyArray<keyof SubtitleStylePatch> = [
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

export function pickSubtitleStyle(subtitle: SubtitlePrefs): SubtitleStylePatch {
  return {
    fontSize: subtitle.fontSize,
    landscapeFontSize: subtitle.landscapeFontSize,
    mode: subtitle.mode,
    backgroundOpacity: subtitle.backgroundOpacity,
    originalFont: subtitle.originalFont,
    translationFont: subtitle.translationFont,
    originalWeight: subtitle.originalWeight,
    translationWeight: subtitle.translationWeight,
    landscapePosition: subtitle.landscapePosition,
    originalColor: subtitle.originalColor,
    translationColor: subtitle.translationColor,
  };
}

export function matchesSubtitlePatch(subtitle: SubtitlePrefs, patch: SubtitleStylePatch): boolean {
  return STYLE_KEYS.every((key) => {
    const current = subtitle[key];
    const expected = patch[key];
    if (typeof expected === 'number' && typeof current === 'number') {
      return Math.abs(current - expected) < 0.001;
    }
    return current === expected;
  });
}
