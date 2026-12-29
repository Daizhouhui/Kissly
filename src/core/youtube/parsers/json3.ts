import { AppError, err, ok, type Result } from '../../foundation/result';
import type { RawCue } from '../types';
import { asArray, asFiniteNumber, asString, isRecord } from '../guards';
import {
  flattenCaptionEvents,
  groupCaptionSegments,
  sortAndDedupeCues,
  type TimedEvent,
  type TimedSeg,
} from './segments';

export type Json3Segment = {
  utf8?: string;
  tOffsetMs?: number;
  acAsrConf?: number;
};

export type Json3Event = {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Json3Segment[];
  aAppend?: number;
};

export type Json3Payload = {
  events: Json3Event[];
};

function normalizeSegs(value: unknown): TimedSeg[] {
  const result: TimedSeg[] = [];
  for (const item of asArray(value)) {
    if (!isRecord(item)) continue;
    const seg: TimedSeg = { utf8: asString(item.utf8) };
    if (typeof item.tOffsetMs === 'number' && Number.isFinite(item.tOffsetMs)) {
      seg.tOffsetMs = item.tOffsetMs;
    }
    if (typeof item.acAsrConf === 'number' && Number.isFinite(item.acAsrConf)) {
      seg.acAsrConf = item.acAsrConf;
    }
    result.push(seg);
  }
  return result;
}

export function normalizeJson3Payload(payload: unknown): TimedEvent[] | null {
  if (!isRecord(payload) || !Array.isArray(payload.events)) return null;
  const events: TimedEvent[] = [];
  for (const raw of asArray(payload.events)) {
    if (!isRecord(raw)) continue;
    const event: TimedEvent = {
      tStartMs: asFiniteNumber(raw.tStartMs, 0),
      dDurationMs: asFiniteNumber(raw.dDurationMs, 0),
      segs: normalizeSegs(raw.segs),
    };
    const append = asFiniteNumber(raw.aAppend, NaN);
    if (Number.isFinite(append)) event.aAppend = append;
    events.push(event);
  }
  return events;
}

export function parseJson3(payload: unknown, languageCode = 'auto'): Result<RawCue[], AppError> {
  const events = normalizeJson3Payload(payload);
  if (!events) {
    return err(
      AppError.parse('json3 payload must be an object with an events array', {
        code: 'invalid_json3',
      }),
    );
  }
  if (!events.length) return ok([]);
  return ok(
    sortAndDedupeCues(
      groupCaptionSegments(flattenCaptionEvents(events, languageCode), languageCode),
    ),
  );
}
