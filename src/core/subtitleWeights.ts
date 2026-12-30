import type { SubtitleWeight } from './types';
import {
  SUBTITLE_WEIGHT_TO_FONT_WEIGHT,
  subtitleFontWeight,
  type SubtitleFontWeight,
} from './settings/subtitleAppearance';

export type { SubtitleFontWeight };

/** Canonical weight map (single source: settings/subtitleAppearance). */
export { SUBTITLE_WEIGHT_TO_FONT_WEIGHT };

/**
 * Resolve a subtitle weight enum to the RN Text weight token. Kept free of
 * React Native imports so the typography rules can be unit tested directly.
 */
export function fontWeightFor(weight: SubtitleWeight): SubtitleFontWeight {
  return subtitleFontWeight(weight);
}
