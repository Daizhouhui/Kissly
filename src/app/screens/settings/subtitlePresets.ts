import {
  DEFAULT_SETTINGS,
  SUBTITLE_PRESETS as CORE_SUBTITLE_PRESETS,
  type SubtitlePrefs,
  type SubtitlePresetId,
  type SubtitleStylePatch,
} from '@/src/core/settings';
import type { AppKey } from '@/src/app/i18n/i18nFacade';

export type { SubtitlePresetId };

export type SubtitlePreset = {
  id: SubtitlePresetId;
  nameKey: AppKey;
  descKey: AppKey;
  patch: SubtitleStylePatch;
};

/** 内置预设的文案键留在 UI 层；样式补丁单一来源在 core 契约 SUBTITLE_PRESETS。 */
const PRESET_I18N: Record<SubtitlePresetId, { nameKey: AppKey; descKey: AppKey }> = {
  default: { nameKey: 'settings.presetDefault', descKey: 'settings.presetDefaultDesc' },
  compact: { nameKey: 'settings.presetCompact', descKey: 'settings.presetCompactDesc' },
  cinema: { nameKey: 'settings.presetCinema', descKey: 'settings.presetCinemaDesc' },
  focus: { nameKey: 'settings.presetFocus', descKey: 'settings.presetFocusDesc' },
};

export const SUBTITLE_PRESETS: readonly SubtitlePreset[] = CORE_SUBTITLE_PRESETS.map((preset) => ({
  id: preset.id,
  ...PRESET_I18N[preset.id],
  patch: preset.patch,
}));

/** 样式字段白名单：模板快照、预设匹配、恢复默认都只触碰这些字段。 */
export const STYLE_PATCH_KEYS: ReadonlyArray<keyof SubtitleStylePatch> = [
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
  'edgeStyle',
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
    edgeStyle: subtitle.edgeStyle,
  };
}

/** 恢复默认字幕外观：只取样式字段的默认值，行为类开关不动。 */
export function defaultSubtitleStylePatch(): SubtitleStylePatch {
  return pickSubtitleStyle(DEFAULT_SETTINGS.subtitle);
}

export function matchesSubtitlePatch(subtitle: SubtitlePrefs, patch: SubtitleStylePatch): boolean {
  return STYLE_PATCH_KEYS.every((key) => {
    const current = subtitle[key];
    const expected = patch[key];
    if (typeof expected === 'number' && typeof current === 'number') {
      return Math.abs(current - expected) < 0.001;
    }
    return current === expected;
  });
}
