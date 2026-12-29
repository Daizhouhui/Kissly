import type { Logger } from '../../core/foundation';
import type { CaptionCoordinator } from './captions';

export type ResolvedCueEnded = {
  cueRange: { start: number; end: number } | null;
  nextCueRange: { start: number; end: number } | null;
  nextCueIndex: number | null;
};

/**
 * Resolve the cue-ended bridge payload. The active cue may have moved while the
 * next-cue lookup was awaiting; a stale lookup is discarded instead of emitting
 * a range for a cue that is no longer active.
 */
export async function resolveCueEnded(
  captions: CaptionCoordinator,
  anchor: number,
  logger?: Logger,
): Promise<ResolvedCueEnded> {
  const cueRange = captions.cueRangeAt(anchor);
  let nextCueRange: { index: number; range: { start: number; end: number } } | null = null;
  if (anchor >= 0) {
    try {
      nextCueRange = await captions.nextCueRange(anchor);
    } catch (error) {
      logger?.warn('next cue lookup failed', { activeIndex: anchor }, error);
    }
  }
  const stale = captions.getActiveIndex() !== anchor;
  const currentCueRange = stale ? captions.cueRangeAt(captions.getActiveIndex()) : cueRange;
  return {
    cueRange: currentCueRange,
    nextCueRange: stale ? null : (nextCueRange?.range ?? null),
    nextCueIndex: stale ? null : (nextCueRange?.index ?? null),
  };
}
