import type { SubtitleMode, SubtitleWeight } from './types';
import {
  SUBTITLE_METRICS_RULES,
  subtitleFontWeight,
  type SubtitleFontWeight,
} from './settings/subtitleAppearance';

export type SubtitleSurface = 'portrait' | 'listening' | 'landscape';
export type SubtitleLine = 'original' | 'translation';

export type SubtitleTextMetrics = {
  fontSize: number;
  lineHeight?: number;
  fontWeight: SubtitleFontWeight;
};

type SubtitleMetricsInput = {
  surface: SubtitleSurface;
  line: SubtitleLine;
  mode: SubtitleMode;
  baseSize: number;
  weight: SubtitleWeight;
  /** Preview-only scale; real surfaces always pass 1. */
  scale?: number;
};

/**
 * Single source of truth for subtitle type. Portrait and precision listening
 * use the same formula; landscape keeps the font's natural line height.
 * Formula rules live in settings/subtitleAppearance; this wrapper preserves
 * the existing input/output shape and behavior.
 */
export function subtitleTextMetrics({
  surface,
  line,
  mode,
  baseSize,
  weight,
  scale = 1,
}: SubtitleMetricsInput): SubtitleTextMetrics {
  const landscape = surface === 'landscape';
  const translationOnly = mode === 'translation';
  const translationRules = landscape
    ? SUBTITLE_METRICS_RULES.translation.landscape
    : SUBTITLE_METRICS_RULES.translation.portrait;
  const size =
    line === 'original'
      ? baseSize
      : translationOnly
        ? baseSize
        : Math.max(translationRules.minSize, baseSize - translationRules.delta);
  const scaledSize = Math.round(size * scale * 100) / 100;
  const lineHeight = landscape
    ? undefined
    : Math.round(
        (line === 'original'
          ? Math.max(SUBTITLE_METRICS_RULES.lineHeight.originalMinSize, size) *
            SUBTITLE_METRICS_RULES.lineHeight.originalFactor
          : size * SUBTITLE_METRICS_RULES.lineHeight.translationFactor) * scale,
      );
  return {
    fontSize: scaledSize,
    lineHeight,
    fontWeight: subtitleFontWeight(weight),
  };
}
