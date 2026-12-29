import { parseCaptionText, type RawCue } from '../../core/youtube';
import type { BridgeEvent } from '../bridge/types';

/**
 * Convert a bridge caption payload (structured cues or raw text) into the local
 * RawCue list. Returns an empty list for an error or an unparseable payload.
 */
export function parseBridgeCues(
  event: Extract<BridgeEvent, { kind: 'caption-payload' | 'caption-error' }>,
): RawCue[] {
  if (event.kind === 'caption-error') return [];
  let cues: RawCue[] = [];
  if (event.cues?.length) {
    cues = event.cues.map((cue) => ({
      start: cue.start,
      end: cue.end,
      text: cue.text,
      tokens: cue.tokens,
      timingPrecision: cue.timingPrecision,
    }));
  } else if (event.text) {
    const parsed = parseCaptionText(event.text, event.lang ?? 'en');
    if (parsed.ok) cues = parsed.value;
  }
  return cues;
}
