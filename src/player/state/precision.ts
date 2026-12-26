import type { ListeningOriginalMode, ListeningTranslationMode } from '../../core/settings';
import type { CueRange } from './types';

export const PRECISION_PREROLL_SECONDS = 0.15;
export const PRECISION_POSTROLL_SECONDS = 0.3;
const PRECISION_NEXT_GAP_SECONDS = 0.08;

export type PrecisionCueLike = {
  start: number;
  end: number;
  speechStart?: number;
  speechEnd?: number;
};

/**
 * Precision listening plays a small padded window around the speech that
 * belongs to one display card. The tail is capped before the next card so a
 * long trailing hold never pulls the next sentence's first words in.
 */
export function precisionRangeForCue(
  cue: PrecisionCueLike | null | undefined,
  next?: PrecisionCueLike | null,
  duration = 0,
): CueRange | null {
  if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end)) return null;
  const speechStart = Number.isFinite(cue.speechStart) ? Number(cue.speechStart) : cue.start;
  const speechEnd =
    Number.isFinite(cue.speechEnd) && Number(cue.speechEnd) > speechStart
      ? Number(cue.speechEnd)
      : cue.end;
  const start = Math.max(0, speechStart - PRECISION_PREROLL_SECONDS);
  let end = speechEnd + PRECISION_POSTROLL_SECONDS;
  if (next) {
    const nextStart = Number.isFinite(next.speechStart) ? Number(next.speechStart) : next.start;
    if (Number.isFinite(nextStart) && nextStart > start) {
      const capped = nextStart - PRECISION_NEXT_GAP_SECONDS;
      end = Math.min(end, Math.max(start + 0.05, capped));
    }
  }
  if (Number.isFinite(duration) && duration > 0) end = Math.min(end, duration);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return { start, end };
}

export function precisionPlaybackRange(
  cues: PrecisionCueLike[],
  index: number,
  duration = 0,
): CueRange | null {
  if (!Array.isArray(cues) || index < 0 || index >= cues.length) return null;
  return precisionRangeForCue(cues[index], cues[index + 1], duration);
}

export function precisionRevealState(
  originalMode: ListeningOriginalMode,
  translationMode: ListeningTranslationMode,
): { revealed: boolean; translationVisible: boolean } {
  const revealed = originalMode === 'always';
  const translationVisible =
    translationMode === 'always' || (translationMode === 'together' && originalMode === 'always');
  return { revealed, translationVisible };
}

export function precisionNextCueIndex(current: number, total: number): number | null {
  if (!Number.isFinite(current) || total <= 0) return null;
  const next = Math.floor(current) + 1;
  return next >= 0 && next < total ? next : null;
}

export function precisionPassAfterBoundary(
  pass: number,
  totalPasses: number,
): { nextPass: number; repeat: boolean } {
  const total = Math.max(1, Math.floor(totalPasses));
  if (pass < total) return { nextPass: pass + 1, repeat: true };
  return { nextPass: 1, repeat: false };
}
