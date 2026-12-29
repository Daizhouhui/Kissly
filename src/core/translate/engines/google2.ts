import { AppError, ok } from '../../foundation';
import { errorStatus, httpStatusError, toTranslationError } from '../errors';
import type { TranslateOptions, TranslationEngine } from '../types';
import { googleTarget } from './google';
import { mapLimit, resolveEngineTimeout, type EngineDeps } from './shared';

// Google backup uses the translate-pa endpoint from the upstream Kiss
// Translator preset. The key is a bundled public preset, not a personal Google
// account credential; it is injected through EngineDeps.google2ApiKey so no
// secret lives in source. It can be rate-limited or revoked, so it is only a
// fallback.
const GOOGLE2_URL = 'https://translate-pa.googleapis.com/v1/translateHtml';
const GOOGLE2_BATCH_SIZE = 12;

export function encodeGoogle2Text(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function decodeGoogle2Text(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&');
}

export function createGoogle2Engine(deps: EngineDeps): TranslationEngine {
  const translateBatch = async (
    texts: string[],
    from: string,
    to: string,
    timeoutMs: number,
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<string[]> => {
    const body = JSON.stringify([
      [texts.map(encodeGoogle2Text), from === 'auto' ? 'auto' : from, googleTarget(to)],
      'wt_lib',
    ]);
    const response = await deps.gate.withProviderGate(
      'google2',
      () =>
        deps.http.request(GOOGLE2_URL, {
          method: 'POST',
          body,
          timeoutMs,
          signal,
          headers: {
            'Content-Type': 'application/json+protobuf',
            'X-Goog-API-Key': apiKey,
            Accept: '*/*',
          },
        }),
      signal,
    );
    if (response.status < 200 || response.status >= 300) {
      throw httpStatusError('Google backup', response.status, response.text);
    }
    let data: unknown;
    try {
      data = JSON.parse(response.text);
    } catch (error) {
      throw AppError.parse('Google backup returned malformed JSON', {
        code: 'PARSE_ERROR',
        cause: error,
      });
    }
    const rows = Array.isArray(data) ? data : [];
    const translated = Array.isArray(rows[0]) ? rows[0] : [];
    if (translated.length < texts.length) {
      throw AppError.parse('Google backup returned incomplete results', {
        code: 'COUNT_MISMATCH',
      });
    }
    return texts.map((_, index) => decodeGoogle2Text(String(translated[index] ?? '')));
  };

  return {
    id: 'google2',
    async translate(texts: string[], opts: TranslateOptions) {
      if (!texts.length) return ok([]);
      const apiKey = (deps.google2ApiKey ?? '').trim();
      if (!apiKey) {
        return {
          ok: false,
          error: AppError.auth('Google backup API key is not configured', {
            code: 'MISSING_API_KEY',
          }),
        };
      }
      const settings = deps.getSettings();
      const from = opts.from ?? settings.sourceLang;
      const to = opts.to ?? settings.targetLang;
      const timeoutMs = resolveEngineTimeout(settings, opts);
      const signal = opts.signal;
      const batches: string[][] = [];
      for (let index = 0; index < texts.length; index += GOOGLE2_BATCH_SIZE) {
        batches.push(texts.slice(index, index + GOOGLE2_BATCH_SIZE));
      }
      try {
        const results = await mapLimit(batches, 2, (batch) =>
          translateBatch(batch, from, to, timeoutMs, apiKey, signal),
        );
        return ok(results.flat());
      } catch (error) {
        const appError = toTranslationError(error);
        if (errorStatus(appError) === 429) {
          deps.logger?.warn('google2 rate limited', undefined, appError);
        }
        return { ok: false, error: appError };
      }
    },
  };
}
