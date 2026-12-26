import { computeActiveCueIndex, lowerBoundStart, upperBoundStart } from './cueIndex';
import type { Cue } from './types';

/**
 * Playback window constants copied from the reference implementation's
 * production-calibrated values (a 6h video once exhausted app memory, so the
 * window is hard-capped in both time and cue count).
 */
export const MAX_WINDOW_CUES = 128;
export const WINDOW_BEFORE_SECONDS = 60;
export const WINDOW_AFTER_SECONDS = 60;
export const WINDOW_CUES_BEFORE_ANCHOR = MAX_WINDOW_CUES / 2;

export type WindowBounds = {
  startIndex: number;
  endIndex: number;
  anchorIndex: number;
};

export function computeWindowBounds(
  cues: Pick<Cue, 'start'>[],
  timeSec: number,
): WindowBounds | null {
  if (!cues.length) return null;
  const anchorIndex = computeActiveCueIndex(cues, timeSec);
  if (anchorIndex < 0) return null;
  const time = Number.isFinite(timeSec) ? timeSec : cues[anchorIndex].start;
  let lo = lowerBoundStart(cues, time - WINDOW_BEFORE_SECONDS);
  let hi = upperBoundStart(cues, time + WINDOW_AFTER_SECONDS) - 1;
  lo = Math.min(lo, anchorIndex);
  hi = Math.max(hi, anchorIndex);
  if (lo < 0) lo = 0;
  if (hi >= cues.length) hi = cues.length - 1;
  if (hi < lo) {
    lo = anchorIndex;
    hi = anchorIndex;
  }
  if (hi - lo + 1 > MAX_WINDOW_CUES) {
    const start = Math.max(
      lo,
      Math.min(anchorIndex - WINDOW_CUES_BEFORE_ANCHOR, hi - (MAX_WINDOW_CUES - 1)),
    );
    lo = start;
    hi = start + (MAX_WINDOW_CUES - 1);
  }
  return { startIndex: lo, endIndex: hi, anchorIndex };
}
