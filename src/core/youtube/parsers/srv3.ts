import { AppError, err, ok, type Result } from '../../foundation/result';
import type { RawCue } from '../types';
import {
  flattenCaptionEvents,
  groupCaptionSegments,
  sortAndDedupeCues,
  type TimedEvent,
  type TimedSeg,
} from './segments';

function parseParagraphs(xml: string): TimedEvent[] {
  const events: TimedEvent[] = [];
  const bodyMatch = xml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch ? bodyMatch[1] : xml;
  const paragraphRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  while ((match = paragraphRe.exec(body))) {
    const attrs = match[1];
    const inner = match[2];
    const tMatch = attrs.match(/\bt="(\d+)"/);
    const dMatch = attrs.match(/\bd="(\d+)"/);
    if (!tMatch || !dMatch) continue;
    const tStartMs = Number(tMatch[1]);
    const dDurationMs = Number(dMatch[1]);
    if (!Number.isFinite(tStartMs) || !Number.isFinite(dDurationMs)) continue;
    const wordRe = /<s([^>]*)>([\s\S]*?)<\/s>/gi;
    const segs: TimedSeg[] = [];
    let word: RegExpExecArray | null;
    while ((word = wordRe.exec(inner))) {
      const offset = word[1].match(/\bt="(\d+)"/);
      segs.push({
        utf8: word[2].replace(/<[^>]+>/g, ''),
        ...(offset ? { tOffsetMs: Number(offset[1]), acAsrConf: 1 } : {}),
      });
    }
    if (!segs.length) {
      segs.push({ utf8: inner.replace(/<[^>]+>/g, '') });
    }
    events.push({ tStartMs, dDurationMs, segs });
  }
  return events;
}

export function parseSrv3(xml: string, languageCode = 'auto'): Result<RawCue[], AppError> {
  if (typeof xml !== 'string' || !xml.trim()) {
    return err(
      AppError.parse('srv3/timedtext payload is empty', {
        code: 'empty_srv3',
      }),
    );
  }
  const looksLikeTimedText = /<timedtext|<transcript/i.test(xml);
  if (!looksLikeTimedText) {
    return err(
      AppError.parse('srv3/timedtext payload has no timedtext body', {
        code: 'invalid_srv3',
      }),
    );
  }
  const events = parseParagraphs(xml);
  if (!events.length) return ok([]);
  return ok(
    sortAndDedupeCues(
      groupCaptionSegments(flattenCaptionEvents(events, languageCode), languageCode),
    ),
  );
}
