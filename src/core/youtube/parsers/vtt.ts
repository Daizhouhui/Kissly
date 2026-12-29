import { AppError, err, ok, type Result } from '../../foundation/result';
import type { RawCue } from '../types';
import { cleanTimedText, groupCaptionSegments, isNonSpeech, type TimedSegment } from './segments';

const TIMING_PATTERN =
  /^(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{1,3})/;

function timingToSeconds(
  hours: string | undefined,
  minutes: string,
  seconds: string,
  millis: string,
): number {
  // Milliseconds may carry 1–3 digits (e.g. `.5` or `.25`); pad to the right
  // so `5` means 500 ms rather than 5 ms.
  const milliseconds = Number(millis.padEnd(3, '0'));
  return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds) + milliseconds / 1000;
}

export function parseVtt(vtt: string, languageCode = 'auto'): Result<RawCue[], AppError> {
  if (typeof vtt !== 'string' || !vtt.trim()) {
    return err(AppError.parse('vtt payload is empty', { code: 'empty_vtt' }));
  }
  const lines = vtt
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split('\n');
  const firstContent = lines.find((line) => line.trim());
  const hasTiming = lines.some((line) => TIMING_PATTERN.test(line));
  if (!firstContent || (!/^WEBVTT/i.test(firstContent) && !hasTiming)) {
    return err(
      AppError.parse('vtt payload has no WEBVTT header or timing line', {
        code: 'invalid_vtt',
      }),
    );
  }

  const segments: TimedSegment[] = [];
  let start = 0;
  let end = 0;
  let textLines: string[] = [];
  let previousLastLine = '';
  let sawInlineTags = false;

  const flush = () => {
    const duration = end - start;
    if (duration > 0 && textLines.length) {
      const cleanedLines = textLines.map(cleanTimedText).filter(Boolean);
      const firstLine = cleanedLines[0] ?? '';
      const lastLine = cleanedLines[cleanedLines.length - 1] ?? '';
      const rolling =
        sawInlineTags &&
        cleanedLines.length >= 2 &&
        !!previousLastLine &&
        (firstLine === previousLastLine ||
          firstLine.startsWith(`${previousLastLine} `) ||
          previousLastLine.startsWith(`${firstLine} `));
      const taggedLine = [...textLines]
        .reverse()
        .find((line) => /<(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{1,3})>/.test(line));
      let produced = false;
      if (taggedLine) {
        sawInlineTags = true;
        const tagRe = /<(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{1,3})>/g;
        let cursorTime = start;
        let cursorIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = tagRe.exec(taggedLine))) {
          const at = timingToSeconds(match[1], match[2], match[3], match[4]);
          const text = cleanTimedText(taggedLine.slice(cursorIndex, match.index));
          if (text && at > cursorTime && at <= end) {
            segments.push({ text, start: cursorTime, end: at, precision: 'word' });
            produced = true;
          }
          cursorTime = Math.max(cursorTime, Math.min(at, end));
          cursorIndex = tagRe.lastIndex;
        }
        const tail = cleanTimedText(taggedLine.slice(cursorIndex));
        if (tail && end > cursorTime) {
          segments.push({ text: tail, start: cursorTime, end, precision: 'word' });
          produced = true;
        }
      }
      if (!produced) {
        const joined = rolling ? lastLine : cleanTimedText(textLines.join(' '));
        if (joined && duration >= 0.05) {
          segments.push({ text: joined, start, end, precision: 'cue' });
        }
      }
      if (lastLine) previousLastLine = lastLine;
    }
    textLines = [];
    start = 0;
    end = 0;
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const timing = line.match(TIMING_PATTERN);
    if (timing) {
      flush();
      start = timingToSeconds(timing[1], timing[2], timing[3], timing[4]);
      end = timingToSeconds(timing[5], timing[6], timing[7], timing[8]);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (/^(WEBVTT|NOTE|Kind:|Language:)/i.test(line)) continue;
    const trimmedLine = line.trim();
    if (/^\d+$/.test(trimmedLine)) {
      let next = lineIndex + 1;
      while (next < lines.length && !lines[next].trim()) next += 1;
      if (next < lines.length && TIMING_PATTERN.test(lines[next])) continue;
    }
    textLines.push(trimmedLine);
  }
  flush();

  return ok(
    groupCaptionSegments(
      segments.filter(
        (item) =>
          item.text &&
          !isNonSpeech(item.text) &&
          Number.isFinite(item.start) &&
          Number.isFinite(item.end) &&
          item.end > item.start,
      ),
      languageCode,
    ),
  );
}
