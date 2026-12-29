import { AppError, ok, systemClock } from '../../foundation';
import { TARGET_LANGUAGES } from '../../settings';
import { errorStatus, httpStatusError, toTranslationError } from '../errors';
import type { TranslateOptions, TranslationEngine } from '../types';
import { GoogleShapeError, parseBatchResponse, splitBatches } from './googleBatch';
import { resolveEngineTimeout, waitMs, type EngineDeps } from './shared';

const BATCH_URL = 'https://translate.googleapis.com/translate_a/t';
const SINGLE_URL = 'https://translate.googleapis.com/translate_a/single';

const GOOGLE_HEADERS: Record<string, string> = {
  Accept: '*/*',
  'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
  Origin: 'https://translate.google.com',
  Referer: 'https://translate.google.com/',
};

export function googleTarget(code: string): string {
  return TARGET_LANGUAGES.find((item) => item.code === code)?.google ?? code;
}

function sourceParam(from: string): string {
  return from === 'auto' || !from ? 'auto' : from;
}

function nonRetryable(status: unknown): boolean {
  // 4xx from a provider is permanent for this attempt. In particular 429 must
  // fall straight through to the outer provider chain: retrying here would
  // queue behind the gate cooldown and delay fallback by 3-30s.
  return typeof status === 'number' && status >= 400 && status < 500;
}

function parseSingleResponse(text: string): string {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw AppError.parse('Google returned malformed JSON', { code: 'PARSE_ERROR', cause: error });
  }
  const rows = Array.isArray(data) ? data : [];
  const segments = Array.isArray(rows[0]) ? rows[0] : [];
  const translated = segments
    .map((segment: unknown) =>
      Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : '',
    )
    .join('');
  if (!translated) {
    throw AppError.parse('Google returned an empty result', { code: 'EMPTY_RESULT' });
  }
  return translated;
}

export function createGoogleEngine(deps: EngineDeps): TranslationEngine {
  const clock = deps.clock ?? systemClock;

  const requestBatch = async (
    texts: string[],
    from: string,
    to: string,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<string[]> => {
    const url = `${BATCH_URL}?client=gtx&sl=${encodeURIComponent(
      sourceParam(from),
    )}&tl=${encodeURIComponent(googleTarget(to))}`;
    const body = texts.map((text) => `q=${encodeURIComponent(text)}`).join('&');

    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await deps.gate.withProviderGate(
          'google',
          () =>
            deps.http.request(url, {
              method: 'POST',
              body,
              timeoutMs,
              headers: GOOGLE_HEADERS,
              signal,
            }),
          signal,
        );
        if (response.status < 200 || response.status >= 300) {
          throw httpStatusError('Google', response.status, response.text);
        }
        return parseBatchResponse(response.text, texts.length);
      } catch (error) {
        lastError = error;
        // A format/count problem is not fixed by waiting; the caller falls back
        // to per-cue requests for this batch instead.
        if (error instanceof GoogleShapeError) break;
        if (nonRetryable(errorStatus(error))) break;
        if (attempt === 0) await waitMs(300 * (attempt + 1), clock);
      }
    }
    throw lastError;
  };

  const translateOne = async (
    text: string,
    from: string,
    to: string,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<string> => {
    const url =
      SINGLE_URL +
      `?client=gtx&sl=${encodeURIComponent(sourceParam(from))}&tl=${encodeURIComponent(
        googleTarget(to),
      )}&dt=t&q=${encodeURIComponent(text)}`;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await deps.gate.withProviderGate(
          'google',
          () =>
            deps.http.request(url, {
              timeoutMs,
              headers: GOOGLE_HEADERS,
              signal,
            }),
          signal,
        );
        if (response.status < 200 || response.status >= 300) {
          throw httpStatusError('Google', response.status, response.text);
        }
        return parseSingleResponse(response.text);
      } catch (error) {
        lastError = error;
        if (nonRetryable(errorStatus(error))) break;
        if (attempt === 0) await waitMs(300 * (attempt + 1), clock);
      }
    }
    throw lastError;
  };

  /**
   * A batch that comes back with the wrong item count (or unparseable JSON) is
   * retried line by line, so one odd cue cannot blank out eleven neighbours.
   * HTTP failures are rethrown: during a 429 the gate is cooling down and
   * firing a dozen per-cue requests would make the throttle worse.
   */
  const translateBatch = async (
    texts: string[],
    from: string,
    to: string,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<string[]> => {
    try {
      return await requestBatch(texts, from, to, timeoutMs, signal);
    } catch (error) {
      if (!(error instanceof GoogleShapeError)) throw error;
      const output: string[] = [];
      for (const text of texts) {
        output.push(await translateOne(text, from, to, timeoutMs, signal));
      }
      return output;
    }
  };

  return {
    id: 'google',
    async translate(texts: string[], opts: TranslateOptions) {
      if (!texts.length) return ok([]);
      const settings = deps.getSettings();
      const from = opts.from ?? settings.sourceLang;
      const to = opts.to ?? settings.targetLang;
      const timeoutMs = resolveEngineTimeout(settings, opts);
      const signal = opts.signal;
      const output = texts.map(() => '');
      const pending: { index: number; text: string }[] = [];
      texts.forEach((text, index) => {
        if (text.trim()) pending.push({ index, text });
      });
      if (!pending.length) return ok(output);

      try {
        // Batches run one after another: the outer session workers already
        // provide concurrency, and the provider gate stays the cap.
        for (const batch of splitBatches(pending)) {
          const translated = await translateBatch(
            batch.map((item) => item.text),
            from,
            to,
            timeoutMs,
            signal,
          );
          batch.forEach((item, offset) => {
            const value = translated[offset];
            if (typeof value === 'string' && value.trim()) {
              output[item.index] = value;
            }
          });
        }
        return ok(output);
      } catch (error) {
        return { ok: false, error: toTranslationError(error) };
      }
    },
  };
}
