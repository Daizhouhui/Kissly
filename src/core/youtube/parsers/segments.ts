import type { CueTimingPrecision, CueToken, RawCue } from '../types';
import { decodeHtmlEntities, stripCaptionMarkers } from '../html';

/**
 * Word/segment timing core shared by json3, srv3 and vtt parsers. The
 * behaviour is ported from the legacy parser (which the 110 legacy tests treat
 * as the oracle); the only change is full typing of the payload.
 */

export type TimedSegment = {
  text: string;
  start: number;
  end: number;
  precision?: CueTimingPrecision;
};

export type TimedSeg = {
  utf8: string;
  tOffsetMs?: number;
  acAsrConf?: number;
};

export type TimedEvent = {
  tStartMs: number;
  dDurationMs: number;
  segs: TimedSeg[];
  aAppend?: number;
};

export const NO_SPACE_LANGUAGES = ['zh', 'ja', 'ko', 'th', 'lo', 'km', 'my'];
const NON_SPEECH_RE = /^(?:>>\s*)?(?:\[[^\]\r\n]+\]\s*)+$/u;
const LONG_LINE = 120;
const PAUSE_MS = 1000;
const MIN_ADAPTIVE_PAUSE_MS = 550;
const MAX_DURATION_MS = 10000;

export function isNoSpaceLanguage(languageCode: string): boolean {
  const lower = String(languageCode ?? '').toLowerCase();
  return NO_SPACE_LANGUAGES.some((lang) => lower.startsWith(lang));
}

export function decodeEntities(value: string): string {
  return decodeHtmlEntities(value.replace(/&nbsp;/g, ' ').replace(/\u200B/g, ''));
}

export function cleanTimedText(value: unknown): string {
  return stripCaptionMarkers(decodeEntities(String(value ?? '').replace(/<[^>]+>/g, '')))
    .replace(/\s+/g, ' ')
    .trim();
}

export function isNonSpeech(text: string): boolean {
  return NON_SPEECH_RE.test(text.trim());
}

function adaptivePauseMs(segments: TimedSegment[]): number {
  const gaps: number[] = [];
  for (let index = 1; index < segments.length; index += 1) {
    const previous = segments[index - 1];
    const current = segments[index];
    if (previous.precision !== 'word' && current.precision !== 'word') {
      continue;
    }
    const gap = (current.start - previous.end) * 1000;
    if (gap > 80 && gap < 2500) gaps.push(gap);
  }
  if (gaps.length < 12) return PAUSE_MS;
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const deviations = sorted.map((gap) => Math.abs(gap - median)).sort((a, b) => a - b);
  const mad = deviations[Math.floor(deviations.length / 2)];
  const threshold = median + 2.2 * 1.4826 * mad;
  return Math.round(Math.min(PAUSE_MS, Math.max(MIN_ADAPTIVE_PAUSE_MS, threshold)));
}

function eventText(event: TimedEvent): string {
  return cleanTimedText(event.segs.map((seg) => seg.utf8).join(' '));
}

function eventKey(event: TimedEvent): string {
  const text = eventText(event);
  if (!text) return '';
  return `${Number(event.tStartMs) || 0}|${Number(event.dDurationMs) || 0}|${text}`;
}

function cueIdentityKey(cue: RawCue): string {
  const tokens = (cue.tokens ?? [])
    .map((token) => `${token.text}:${token.start}-${token.end}`)
    .join(',');
  return `${cue.start}|${cue.end}|${cue.text}|${tokens}`;
}

/**
 * Sorts cues by start/end and removes fully identical duplicates. Applied at
 * the json3/srv3 parser exit so a malformed or rolling payload that arrives
 * out of order still yields a stable, deduplicated cue list.
 */
export function sortAndDedupeCues(cues: RawCue[]): RawCue[] {
  if (cues.length <= 1) return [...cues];
  const sorted = [...cues].sort(
    (a, b) => a.start - b.start || a.end - b.end || a.text.localeCompare(b.text),
  );
  const seen = new Set<string>();
  const result: RawCue[] = [];
  for (const cue of sorted) {
    const key = cueIdentityKey(cue);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cue);
  }
  return result;
}

function expandWords(text: string, startMs: number, endMs: number): TimedSegment[] | null {
  const words = text.split(' ').filter(Boolean);
  if (words.length < 2 || !Number.isFinite(endMs) || endMs <= startMs) {
    return null;
  }
  const totalWeight = words.reduce((sum, word) => sum + word.length, 0) || 1;
  let elapsed = 0;
  return words.map((word, index) => {
    const wordStart = startMs + ((endMs - startMs) * elapsed) / totalWeight;
    elapsed += word.length;
    const wordEnd =
      index === words.length - 1 ? endMs : startMs + ((endMs - startMs) * elapsed) / totalWeight;
    return {
      text: word,
      start: wordStart / 1000,
      end: wordEnd / 1000,
      precision: 'word',
    };
  });
}

export function flattenCaptionEvents(
  rawEvents: TimedEvent[],
  languageCode = 'auto',
): TimedSegment[] {
  const events = Array.isArray(rawEvents) ? rawEvents : [];
  const canExpand = !isNoSpaceLanguage(languageCode);
  const segments: TimedSegment[] = [];
  let buffer: TimedSegment | null = null;
  let lastKey = '';
  // Monotonic forward scan: events are consumed in payload order and the
  // current segment start advances monotonically, so a single forward cursor
  // avoids rescanning the tail from every event (the old O(n²) loop).
  let nextEventCursor = 0;
  const nextEventStart = (fromIndex: number, currentStartMs: number): number => {
    if (nextEventCursor <= fromIndex) nextEventCursor = fromIndex + 1;
    while (nextEventCursor < events.length) {
      const start = Number(events[nextEventCursor]?.tStartMs);
      if (Number.isFinite(start) && start > currentStartMs) return start;
      nextEventCursor += 1;
    }
    return NaN;
  };

  const flush = (endAtMs?: number) => {
    if (!buffer) return;
    const endAt =
      Number.isFinite(endAtMs) && endAtMs !== undefined ? Number(endAtMs) / 1000 : undefined;
    if (endAt !== undefined && (!buffer.end || buffer.end > endAt)) {
      buffer.end = endAt;
    }
    if (Number.isFinite(buffer.end) && buffer.end > buffer.start) {
      segments.push({ ...buffer });
    }
    buffer = null;
  };

  for (let eventIndex = 0; eventIndex < events.length; eventIndex += 1) {
    const event = events[eventIndex];
    const key = eventKey(event);
    if (key && key === lastKey) continue;
    const segs = event.segs;
    const tStartMs = Number(event.tStartMs) || 0;
    const dDurationMs = Number(event.dDurationMs) || 0;
    if (key) lastKey = key;

    for (let segIndex = 0; segIndex < segs.length; segIndex += 1) {
      const seg = segs[segIndex];
      const text = cleanTimedText(seg.utf8);
      const startMs = tStartMs + (Number(seg.tOffsetMs) || 0);

      if (!text || isNonSpeech(text)) {
        if (!buffer || startMs > buffer.start * 1000) flush(startMs);
        continue;
      }

      flush(startMs);
      const nextOffset =
        segIndex === segs.length - 1 ? dDurationMs : Number(segs[segIndex + 1]?.tOffsetMs) || 0;
      const declaredEnd = tStartMs + nextOffset;
      const followingStart = nextEventStart(eventIndex, startMs);
      const effectiveEnd =
        segIndex === segs.length - 1 && Number.isFinite(followingStart) && followingStart > startMs
          ? Math.min(declaredEnd, followingStart)
          : declaredEnd;

      const hasOffset = Number.isFinite(Number(seg.tOffsetMs));
      const asr = seg.acAsrConf !== undefined;
      const precision: CueTimingPrecision = asr || hasOffset ? 'word' : 'cue';
      const expanded =
        asr && canExpand && text.includes(' ') ? expandWords(text, startMs, effectiveEnd) : null;
      if (expanded?.length) {
        segments.push(...expanded.slice(0, -1));
        buffer = expanded[expanded.length - 1];
        continue;
      }

      buffer = { text, start: startMs / 1000, end: 0, precision };
      if (segIndex === segs.length - 1) {
        buffer.end = (tStartMs + dDurationMs) / 1000;
      }
    }
  }

  flush();
  return segments.filter(
    (item) =>
      item.text &&
      Number.isFinite(item.start) &&
      Number.isFinite(item.end) &&
      item.end > item.start,
  );
}

function isSentenceEnd(text: string): boolean {
  return /[.!?…][”’"')\]]*$/.test(text.trim());
}

function isComma(text: string): boolean {
  return /[,，、;；:：]$/.test(text.trim());
}

export function groupCaptionSegments(segments: TimedSegment[], languageCode = 'auto'): RawCue[] {
  if (!segments.length) return [];
  const noSpace = isNoSpaceLanguage(languageCode);
  const cues: RawCue[] = [];
  let current: TimedSegment[] = [];
  let charCount = 0;
  let wordCount = 0;
  const adaptivePause = adaptivePauseMs(segments);

  const flush = () => {
    if (!current.length) return;
    const text = noSpace
      ? current.map((item) => item.text).join('')
      : current
          .map((item) => item.text)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
    if (text) {
      const hasWordSegments = current.some((item) => item.precision === 'word');
      const tokens: CueToken[] | undefined = hasWordSegments
        ? current
            .filter(
              (item) =>
                Number.isFinite(item.start) && Number.isFinite(item.end) && item.end > item.start,
            )
            .map((item) => ({
              text: item.text,
              start: Number(item.start.toFixed(3)),
              end: Number(item.end.toFixed(3)),
            }))
        : undefined;
      const start = current[0].start;
      const end = Math.max(current[current.length - 1].end, start + 0.18);
      cues.push({
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        text,
        ...(tokens?.length
          ? { tokens, timingPrecision: 'word' as const }
          : { timingPrecision: 'cue' as const }),
      });
    }
    current = [];
    charCount = 0;
    wordCount = 0;
  };

  for (const segment of segments) {
    const last = current[current.length - 1];
    if (last) {
      const gapMs = (segment.start - last.end) * 1000;
      const durationMs = (segment.start - current[0].start) * 1000;
      const nextChars = charCount + segment.text.length + (noSpace ? 0 : 1);
      const nextWords = wordCount + segment.text.split(/\s+/).filter(Boolean).length;
      const isAdaptivePause =
        !noSpace &&
        wordCount >= 5 &&
        durationMs >= 1200 &&
        gapMs > adaptivePause &&
        gapMs <= PAUSE_MS;
      const shouldFlush =
        isSentenceEnd(last.text) ||
        gapMs > PAUSE_MS ||
        isAdaptivePause ||
        durationMs > MAX_DURATION_MS ||
        nextChars > LONG_LINE ||
        (isComma(last.text) && nextWords >= 15);
      if (shouldFlush) flush();
    }
    current.push(segment);
    charCount += segment.text.length + (noSpace ? 0 : 1);
    wordCount += segment.text.split(/\s+/).filter(Boolean).length;
  }
  flush();

  return cues.filter((cue) => cue.text.trim() && cue.end > cue.start);
}
