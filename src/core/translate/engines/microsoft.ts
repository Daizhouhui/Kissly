import { AppError, ok, systemClock, type HttpResponse } from '../../foundation';
import { TARGET_LANGUAGES } from '../../settings';
import { errorStatus, httpStatusError, toTranslationError } from '../errors';
import type { TranslateOptions, TranslationEngine } from '../types';
import { resolveEngineTimeout, splitByBudget, waitMs, type EngineDeps } from './shared';

const MAX_CHARS = 900;
const MAX_ITEMS = 12;
const RETRY_DELAY_MS = 300;

export function microsoftTarget(code: string): string {
  return TARGET_LANGUAGES.find((item) => item.code === code)?.microsoft ?? code;
}

function extractTranslation(item: unknown): string {
  if (!item || typeof item !== 'object') return '';
  const record = item as {
    translations?: Array<{ text?: unknown }>;
    translation?: { text?: unknown };
    text?: unknown;
  };
  const value = record.translations?.[0]?.text ?? record.translation?.text ?? record.text ?? '';
  return typeof value === 'string' ? value : String(value);
}

export function parseMicrosoftResponse(text: string, expected: number): string[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw AppError.parse('Microsoft returned malformed JSON', {
      code: 'PARSE_ERROR',
      cause: error,
    });
  }
  if (!Array.isArray(data)) {
    throw AppError.parse('Microsoft returned unexpected payload', { code: 'PARSE_ERROR' });
  }
  const translated = data.map(extractTranslation);
  if (translated.length !== expected) {
    throw AppError.parse(`Microsoft returned ${translated.length} items for ${expected} inputs`, {
      code: 'COUNT_MISMATCH',
    });
  }
  return translated;
}

export function createMicrosoftEngine(deps: EngineDeps): TranslationEngine {
  const clock = deps.clock ?? systemClock;

  return {
    id: 'microsoft',
    async translate(texts: string[], opts: TranslateOptions) {
      if (!texts.length) return ok([]);
      const settings = deps.getSettings();
      const from = opts.from ?? settings.sourceLang;
      const to = opts.to ?? settings.targetLang;
      const timeoutMs = resolveEngineTimeout(settings, opts);
      const signal = opts.signal;
      const target = microsoftTarget(to);
      const source = from === 'auto' ? '' : from;
      const batches = splitByBudget(
        texts.map((text) => ({ text })),
        MAX_ITEMS,
        MAX_CHARS,
      ).map((batch) => batch.map((item) => item.text));
      const output: string[] = [];

      try {
        for (const batch of batches) {
          const url = `https://edge.microsoft.com/translate/translatetext?from=${encodeURIComponent(
            source,
          )}&to=${encodeURIComponent(target)}&isEnterpriseClient=false`;
          let lastError: unknown = null;
          for (let attempt = 0; attempt < 2; attempt += 1) {
            try {
              const response: HttpResponse = await deps.gate.withProviderGate(
                'microsoft',
                () =>
                  deps.http.request(url, {
                    method: 'POST',
                    timeoutMs,
                    signal,
                    body: JSON.stringify(batch),
                      headers: {
                      'Content-Type': 'application/json',
                      Accept: 'application/json',
                      Origin: 'https://edge.microsoft.com',
                      Referer: 'https://edge.microsoft.com/',
                      'User-Agent':
                        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
                    },
                  }),
                signal,
              );
              if (response.status < 200 || response.status >= 300) {
                throw httpStatusError('Microsoft', response.status, response.text);
              }
              output.push(...parseMicrosoftResponse(response.text, batch.length));
              lastError = null;
              break;
            } catch (error) {
              const appError = toTranslationError(error);
              lastError = appError;
              const status = errorStatus(appError);
              const nonRetryable = typeof status === 'number' && status >= 400 && status < 500;
              if (nonRetryable) break;
              if (attempt === 0) await waitMs(RETRY_DELAY_MS * (attempt + 1), clock);
            }
          }
          if (lastError) throw lastError;
        }
        return ok(output);
      } catch (error) {
        return { ok: false, error: toTranslationError(error) };
      }
    },
  };
}
