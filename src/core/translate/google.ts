import { googleTarget } from '../defaults';
import { httpText } from '../http';
import { tr } from '../i18n';
import {
  GoogleShapeError,
  parseBatchResponse,
  splitBatches,
} from './googleBatch';
import { withProviderGate } from './requestGate';

/**
 * Google's free endpoint accepts several `q` fields per call and answers with
 * one translated item per `q`, in order. Sending one cue per request used to
 * cost a whole HTTP round trip per subtitle line (a 400-line video meant 400
 * requests), which is exactly the pattern that gets an IP throttled.
 *
 * Batching cuts the request count by up to 12x while keeping the same provider
 * gate (2 in flight, 200ms apart), so it lowers the ban risk instead of raising
 * it: fewer requests, same concurrency, identical total characters.
 */
const BATCH_URL = 'https://translate.googleapis.com/translate_a/t';
const SINGLE_URL = 'https://translate.googleapis.com/translate_a/single';

const GOOGLE_HEADERS: Record<string, string> = {
  Accept: '*/*',
  'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
  Origin: 'https://translate.google.com',
  Referer: 'https://translate.google.com/',
};

function sourceParam(from: string): string {
  return from === 'auto' || !from ? 'auto' : from;
}

function statusError(status: number, label = 'Google'): Error {
  const error = new Error(`${label} ${status}`) as Error & { status?: number };
  error.status = status;
  return error;
}

function nonRetryable(status: unknown): boolean {
  // 4xx from a provider is permanent for this attempt. In particular 429 must
  // fall straight through to the outer provider chain: retrying here would
  // queue behind the gate cooldown and delay fallback by 3–30s.
  return typeof status === 'number' && status >= 400 && status < 500;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** `translate_a/t` answers per `q`; parse + count check live in googleBatch. */
function parseBatch(text: string, expected: number): string[] {
  return parseBatchResponse(text, expected);
}

async function requestBatch(
  texts: string[],
  from: string,
  to: string,
  timeoutMs: number
): Promise<string[]> {
  const url = `${BATCH_URL}?client=gtx&sl=${encodeURIComponent(
    sourceParam(from)
  )}&tl=${encodeURIComponent(googleTarget(to))}`;
  const body = texts.map((text) => `q=${encodeURIComponent(text)}`).join('&');

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await withProviderGate('google', () =>
        httpText(url, {
          method: 'POST',
          body,
          timeoutMs,
          headers: GOOGLE_HEADERS,
        })
      );
      if (response.status < 200 || response.status >= 300) {
        throw statusError(response.status);
      }
      return parseBatch(response.text, texts.length);
    } catch (error) {
      lastError = error;
      // A format/count problem is not fixed by waiting; the caller falls back
      // to per-cue requests for this batch instead.
      if (error instanceof GoogleShapeError) break;
      if (nonRetryable((error as { status?: unknown })?.status)) break;
      if (attempt === 0) {
        await wait(300 * (attempt + 1));
      }
    }
  }
  throw lastError;
}

async function translateOne(
  text: string,
  from: string,
  to: string,
  timeoutMs: number
): Promise<string> {
  const url =
    SINGLE_URL +
    `?client=gtx&sl=${encodeURIComponent(sourceParam(from))}&tl=${encodeURIComponent(
      googleTarget(to)
    )}&dt=t&q=${encodeURIComponent(text)}`;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await withProviderGate('google', () =>
        httpText(url, { timeoutMs, headers: GOOGLE_HEADERS })
      );
      if (response.status < 200 || response.status >= 300) {
        throw statusError(response.status);
      }
      const data = JSON.parse(response.text);
      const segments = Array.isArray(data?.[0]) ? data[0] : [];
      const translated = segments
        .map((segment: any) => (Array.isArray(segment) ? segment[0] : ''))
        .filter((value: unknown): value is string => typeof value === 'string')
        .join('');
      if (!translated) throw new Error(tr('Google 返回空结果'));
      return translated;
    } catch (error) {
      lastError = error;
      if (nonRetryable((error as { status?: unknown })?.status)) break;
      if (attempt === 0) {
        await wait(300 * (attempt + 1));
      }
    }
  }
  throw lastError;
}

/**
 * A batch that comes back with the wrong item count (or unparseable JSON) is
 * retried line by line, so one odd cue cannot blank out eleven neighbours.
 * HTTP failures are rethrown: during a 429 the gate is cooling down and firing
 * a dozen per-cue requests would make the throttle worse.
 */
async function translateBatch(
  texts: string[],
  from: string,
  to: string,
  timeoutMs: number
): Promise<string[]> {
  try {
    return await requestBatch(texts, from, to, timeoutMs);
  } catch (error) {
    if (!(error instanceof GoogleShapeError)) throw error;
    const output: string[] = [];
    for (const text of texts) {
      output.push(await translateOne(text, from, to, timeoutMs));
    }
    return output;
  }
}

export async function googleTranslate(
  texts: string[],
  from: string,
  to: string,
  timeoutMs: number
): Promise<string[]> {
  if (!texts.length) return [];
  const output = texts.map(() => '');
  const pending: { index: number; text: string }[] = [];
  texts.forEach((text, index) => {
    if (text.trim()) pending.push({ index, text });
  });
  if (!pending.length) return output;

  // Batches run one after another: the outer translateCueList workers already
  // provide concurrency, and the provider gate (2 in flight) stays the cap.
  for (const batch of splitBatches(pending)) {
    const translated = await translateBatch(
      batch.map((item) => item.text),
      from,
      to,
      timeoutMs
    );
    batch.forEach((item, offset) => {
      const value = translated[offset];
      if (typeof value === 'string' && value.trim()) {
        output[item.index] = value;
      }
    });
  }
  return output;
}