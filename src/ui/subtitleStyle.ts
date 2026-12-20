import { Platform } from 'react-native';

import type { Cue, SubtitleFont } from '../core/types';
import { segmentCueByChunks, segmentSubtitleCues } from './sentenceSegmentation';

export { fontWeightFor } from '../core/subtitleWeights';

export function fontFamilyFor(font: SubtitleFont, language: 'source' | 'translation'): string | undefined {
  if (font === 'default') return undefined;
  const english =
    Platform.OS === 'ios'
      ? font === 'serif'
        ? 'Georgia'
        : font === 'geometric'
          ? 'Avenir Next'
          : font === 'kai'
            ? 'Snell Roundhand'
            : 'Avenir Next'
      : font === 'serif'
        ? 'serif'
        : font === 'geometric'
          ? 'sans-serif-light'
          : font === 'kai'
            ? 'cursive'
            : 'sans-serif';
  const chinese =
    Platform.OS === 'ios'
      ? font === 'serif'
        ? 'Songti SC'
        : font === 'kai'
          ? 'Kaiti SC'
          : 'PingFang SC'
      : font === 'serif'
        ? 'serif'
        : font === 'kai'
          ? 'cursive'
          : 'sans-serif';
  return language === 'translation' ? chinese : english;
}

/**
 * "Smart" keeps complete sentences but splits long ones at real clause
 * boundaries. "Whole" keeps one complete sentence per card. Both modes repair
 * caption cues that start/end mid-sentence before grouping.
 */
export function sentenceCues(cues: Cue[], mode: 'smart' | 'whole'): Cue[] {
  return segmentSubtitleCues(cues, mode);
}

export type AiSegmentationPlan = Array<string[] | null>;

/**
 * Render AI-segmented cues. A cue without a valid AI plan (or with a plan that
 * no longer matches the text) falls back to the local smart splitter, so the
 * player never loses subtitles when an AI request fails.
 */
export function sentenceCuesWithAiPlan(
  cues: Cue[],
  plan: AiSegmentationPlan | null
): Cue[] {
  return cues.flatMap((cue, index) => {
    const chunks = plan?.[index];
    if (chunks?.length) {
      const segmented = segmentCueByChunks(cue, chunks);
      if (segmented?.length) return segmented;
    }
    return segmentSubtitleCues([cue], 'smart');
  });
}
