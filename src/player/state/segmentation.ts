import type { Cue, CueWindow } from '../../core/captions';

export type SentenceMode = 'smart' | 'whole' | 'ai';

export type SentenceSegment = {
  id: number;
  startIndex: number;
  endIndex: number;
  start: number;
  end: number;
  text: string;
  translation: string;
  cues: { index: number; cue: Cue }[];
};

export const SEGMENT_MAX_GAP_SEC = 1.2;
export const SEGMENT_MAX_DURATION_SEC = 6;
export const SEGMENT_MAX_CHARS = 96;
export const SEGMENT_CLAUSE_MIN_CHARS = 32;
export const SEGMENT_CLAUSE_GAP_SEC = 0.35;
export const SEGMENT_CLAUSE_DURATION_SEC = 3;

const SENTENCE_ENDING = /[.!?。！？…]["'’”)]*$/;
const CLAUSE_CONJUNCTION =
  /^(and|but|so|because|although|however|then|if|when|while|therefore|or)\b/i;
const TAG_PATTERN = /<[^>]+>/g;
const WHITESPACE_PATTERN = /\s+/g;

function isCjk(char: string): boolean {
  return /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/.test(char);
}

export function cleanCueText(text: string): string {
  return String(text ?? '')
    .replace(TAG_PATTERN, '')
    .replace(WHITESPACE_PATTERN, ' ')
    .trim();
}

export function segmentSeparator(left: string, right: string): string {
  if (!left || !right) return '';
  const leftChar = left[left.length - 1];
  const rightChar = right[0];
  if (/\s/.test(leftChar) || /\s/.test(rightChar)) return '';
  return isCjk(leftChar) || isCjk(rightChar) ? '' : ' ';
}

export function joinSegmentText(left: string, right: string): string {
  if (!left) return right;
  if (!right) return left;
  return `${left}${segmentSeparator(left, right)}${right}`;
}

export function endsSentence(text: string): boolean {
  return SENTENCE_ENDING.test(text.trim());
}

export function startsClause(text: string): boolean {
  return CLAUSE_CONJUNCTION.test(text.trim());
}

/**
 * Whether the next cue should continue the current sentence segment.
 *
 * Mirrors the mature reference rules: a sentence ends on terminal punctuation,
 * a pause longer than 1.2s, a segment longer than 6s or 96 characters, or a
 * natural clause break (32+ characters followed by a conjunction after a short
 * pause or 3s of speech). `ai` mode keeps the same deterministic heuristic as
 * the offline fallback and is the extension point for future AI punctuation.
 */
export function shouldMergeCue(input: {
  text: string;
  nextText: string;
  gapSec: number;
  durationSec: number;
}): boolean {
  const { text, nextText, gapSec, durationSec } = input;
  if (!text || !nextText) return false;
  if (gapSec > SEGMENT_MAX_GAP_SEC) return false;
  if (endsSentence(text)) return false;
  if (durationSec >= SEGMENT_MAX_DURATION_SEC) return false;
  if (text.length >= SEGMENT_MAX_CHARS) return false;
  if (
    text.length >= SEGMENT_CLAUSE_MIN_CHARS &&
    (gapSec >= SEGMENT_CLAUSE_GAP_SEC || durationSec >= SEGMENT_CLAUSE_DURATION_SEC) &&
    startsClause(nextText)
  ) {
    return false;
  }
  return true;
}

function buildSegment(id: number, cues: { index: number; cue: Cue }[]): SentenceSegment {
  let text = '';
  let translation = '';
  for (const item of cues) {
    text = joinSegmentText(text, cleanCueText(item.cue.text));
    const translated = cleanCueText(item.cue.translation ?? '');
    if (translated) translation = joinSegmentText(translation, translated);
  }
  const first = cues[0];
  const last = cues[cues.length - 1];
  return {
    id,
    startIndex: first.index,
    endIndex: last.index,
    start: first.cue.start,
    end: last.cue.end,
    text,
    translation,
    cues,
  };
}

/**
 * Groups the visible cue window into readable sentence segments. Cue indices
 * stay global (window.startIndex + offset) so the active cue, karaoke clock,
 * precision range and loop boundary continue to operate on cue indices; a
 * segment is only a view grouping over a contiguous cue index range.
 */
export function segmentCues(window: CueWindow, mode: SentenceMode): SentenceSegment[] {
  const items = window.cues.map((cue, offset) => ({ index: window.startIndex + offset, cue }));
  if (!items.length) return [];
  if (mode === 'whole') {
    return items.map((item, id) => buildSegment(id, [item]));
  }
  const segments: SentenceSegment[] = [];
  let current: { index: number; cue: Cue }[] = [];
  let text = '';
  let start = 0;
  let end = 0;
  const flush = () => {
    if (!current.length) return;
    segments.push(buildSegment(segments.length, current));
    current = [];
    text = '';
  };
  for (const item of items) {
    const cueText = cleanCueText(item.cue.text);
    if (!current.length) {
      current = [item];
      text = cueText;
      start = item.cue.start;
      end = item.cue.end;
      continue;
    }
    const gapSec = item.cue.start - end;
    const durationSec = end - start;
    if (shouldMergeCue({ text, nextText: cueText, gapSec, durationSec })) {
      current.push(item);
      text = joinSegmentText(text, cueText);
      end = Math.max(end, item.cue.end);
    } else {
      flush();
      current = [item];
      text = cueText;
      start = item.cue.start;
      end = item.cue.end;
    }
  }
  flush();
  return segments;
}

export function segmentIndexForCue(segments: SentenceSegment[], cueIndex: number): number {
  if (cueIndex < 0) return -1;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (cueIndex >= segment.startIndex && cueIndex <= segment.endIndex) return index;
  }
  return -1;
}

export function segmentForCue(
  segments: SentenceSegment[],
  cueIndex: number,
): SentenceSegment | null {
  const index = segmentIndexForCue(segments, cueIndex);
  return index >= 0 ? segments[index] : null;
}

export function segmentRange(segment: SentenceSegment): { start: number; end: number } {
  return { start: segment.start, end: segment.end };
}
