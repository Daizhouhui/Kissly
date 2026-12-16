import type { Cue } from '../core/types';

export const PRECISION_PREROLL_SECONDS = 0.15;
export const PRECISION_POSTROLL_SECONDS = 0.30;
const PRECISION_NEXT_GAP_SECONDS = 0.08;

export type PrecisionPlaybackRange = {
  start: number;
  end: number;
};

/**
 * Precision listening plays a small padded window around the speech that
 * belongs to one display card. The tail is capped before the next card so a
 * long trailing hold never pulls the next sentence's first words in.
 */
export function precisionPlaybackRange(
  cues: Pick<Cue, 'start' | 'end' | 'speechStart' | 'speechEnd'>[],
  index: number,
  duration = 0
): PrecisionPlaybackRange | null {
  if (!Array.isArray(cues) || index < 0 || index >= cues.length) return null;
  const cue = cues[index];
  if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end)) {
    return null;
  }

  const speechStart =
    Number.isFinite(cue.speechStart) ? Number(cue.speechStart) : cue.start;
  const speechEnd =
    Number.isFinite(cue.speechEnd) && Number(cue.speechEnd) > speechStart
      ? Number(cue.speechEnd)
      : cue.end;

  let start = Math.max(0, speechStart - PRECISION_PREROLL_SECONDS);
  let end = speechEnd + PRECISION_POSTROLL_SECONDS;

  const next = cues[index + 1];
  if (next) {
    const nextStart = Number.isFinite(next.speechStart)
      ? Number(next.speechStart)
      : next.start;
    if (Number.isFinite(nextStart) && nextStart > start) {
      // Token ends usually touch the next token's start. Do not let
      // Math.max(speechEnd, ...) erase the safety gap, or the bridge pauses
      // exactly at the next sentence's first word.
      const capped = nextStart - PRECISION_NEXT_GAP_SECONDS;
      end = Math.min(end, Math.max(start + 0.05, capped));
    }
  }

  if (Number.isFinite(duration) && duration > 0) {
    end = Math.min(end, duration);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return null;
  }
  return { start, end };
}