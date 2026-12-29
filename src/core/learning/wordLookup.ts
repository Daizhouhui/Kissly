import { systemClock, type Clock } from '../foundation/clock';
import type { HttpClient } from '../foundation/http';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, type Result } from '../foundation/result';
import { deriveLemma, normalizeWord } from './vocabulary';

/**
 * F-01: long-press word lookup. Translation is injected as a port (the
 * translation module owns engines, throttling and caching); results are cached
 * for 30 days by target language + normalized word. Phonetics come from an
 * optional public dictionary and failures are ignored.
 */

export const WORD_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const WORD_CACHE_PREFIX = 'words:v1:';
export const DICTIONARY_API_BASE = 'https://api.dictionaryapi.dev/api/v2/entries/en/';
export const DICTIONARY_TIMEOUT_MS = 2500;

export type WordLookupResult = {
  word: string;
  lemma: string;
  meaning: string;
  phoneticUs?: string;
  phoneticUk?: string;
  fromCache: boolean;
};

export type DictionaryPhonetic = { us?: string; uk?: string };

export type WordTranslatePort = (
  text: string,
  options: { to: string; contextTitle?: string },
) => Promise<Result<string, AppError>>;

export type WordLookupDeps = {
  kv: KeyValueStore;
  translate: WordTranslatePort;
  http?: HttpClient;
  clock?: Clock;
  logger?: Logger;
  ttlMs?: number;
};

export type LookupWordOptions = {
  targetLang?: string;
  force?: boolean;
  includePhonetics?: boolean;
};

export type WordLookup = {
  lookup(
    rawWord: string,
    sentence: string,
    options?: LookupWordOptions,
  ): Promise<Result<WordLookupResult, AppError>>;
};

export function wordCacheKey(word: string, targetLang: string): string {
  return `${WORD_CACHE_PREFIX}${normalizeWord(targetLang || 'zh-CN')}:${normalizeWord(word)}`;
}

export function isEnglishWordToken(value: string): boolean {
  return /^[\p{Script=Latin}][\p{Script=Latin}'’-]*$/u.test(String(value ?? '').trim());
}

export function cleanMeaning(value: string, word: string): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  // 单字直译偶尔会带上原词或引号；保留译文，仅清理多余换行。
  return text.replace(/\s*\n+\s*/g, '；').trim() || word;
}

export function parseDictionaryPhonetics(payload: unknown): DictionaryPhonetic {
  const result: DictionaryPhonetic = {};
  if (!Array.isArray(payload)) return result;
  for (const entry of payload) {
    if (!entry || typeof entry !== 'object') continue;
    const phonetics = (entry as { phonetics?: unknown }).phonetics;
    if (!Array.isArray(phonetics)) continue;
    for (const item of phonetics) {
      if (!item || typeof item !== 'object') continue;
      const raw = item as { text?: unknown; audio?: unknown };
      const text = typeof raw.text === 'string' ? raw.text.trim() : '';
      if (!text) continue;
      const audio = typeof raw.audio === 'string' ? raw.audio.toLowerCase() : '';
      if (!result.us && /(?:^|[-_/])us(?:[._-]|$)/.test(audio)) result.us = text;
      else if (!result.uk && /(?:^|[-_/])uk(?:[._-]|$)/.test(audio)) result.uk = text;
      else if (!result.us) result.us = text;
      else if (!result.uk) result.uk = text;
      if (result.us && result.uk) return result;
    }
  }
  return result;
}

async function fetchPhonetics(
  word: string,
  http: HttpClient,
  logger?: Logger,
): Promise<DictionaryPhonetic> {
  try {
    const response = await http.request(`${DICTIONARY_API_BASE}${encodeURIComponent(word)}`, {
      method: 'GET',
      timeoutMs: DICTIONARY_TIMEOUT_MS,
    });
    if (response.status !== 200) return {};
    let payload: unknown;
    try {
      payload = JSON.parse(response.text);
    } catch (error) {
      logger?.debug('dictionary response is not valid JSON', { word, error: String(error) });
      return {};
    }
    return parseDictionaryPhonetics(payload);
  } catch (error) {
    logger?.debug('dictionary phonetic lookup failed', { word, error: String(error) });
    return {};
  }
}

type CachedWord = {
  meaning: string;
  phoneticUs?: string;
  phoneticUk?: string;
};

export function createWordLookup(deps: WordLookupDeps): WordLookup {
  const clock = deps.clock ?? systemClock;
  const ttl = deps.ttlMs ?? WORD_CACHE_TTL_MS;

  const loadCached = async (key: string): Promise<CachedWord | null> => {
    try {
      const entry = await deps.kv.get<{ at?: unknown; value?: unknown }>(key);
      if (!entry || typeof entry.at !== 'number' || !entry.at) return null;
      if (clock.now() - entry.at > ttl) {
        void deps.kv.delete(key).catch((error: unknown) => {
          deps.logger?.warn('word lookup cache stale delete failed', { key }, error);
        });
        return null;
      }
      if (!entry.value || typeof entry.value !== 'object') return null;
      const record = entry.value as Record<string, unknown>;
      if (typeof record.meaning !== 'string' || !record.meaning) return null;
      return {
        meaning: record.meaning,
        phoneticUs: typeof record.phoneticUs === 'string' ? record.phoneticUs : undefined,
        phoneticUk: typeof record.phoneticUk === 'string' ? record.phoneticUk : undefined,
      };
    } catch (error) {
      deps.logger?.warn('word lookup cache read failed', { key }, error);
      return null;
    }
  };

  const saveCached = async (key: string, value: CachedWord): Promise<void> => {
    try {
      await deps.kv.set(key, { at: clock.now(), value });
    } catch (error) {
      deps.logger?.warn('word lookup cache write failed', { key }, error);
    }
  };

  const lookup = async (
    rawWord: string,
    sentence: string,
    options: LookupWordOptions = {},
  ): Promise<Result<WordLookupResult, AppError>> => {
    const word = normalizeWord(rawWord);
    if (!word) {
      return err(AppError.parse('Not a valid English word', { code: 'INVALID_WORD' }));
    }
    const targetLang = options.targetLang ?? 'zh-CN';
    const lemma = deriveLemma(word) || word;
    // Cache by lemma so inflected forms of the same word share one entry.
    const key = wordCacheKey(lemma, targetLang);

    if (!options.force) {
      const cached = await loadCached(key);
      if (cached) {
        return ok({
          word,
          lemma,
          meaning: cached.meaning,
          phoneticUs: cached.phoneticUs,
          phoneticUk: cached.phoneticUk,
          fromCache: true,
        });
      }
    }

    const [translation, phonetic] = await Promise.all([
      deps.translate(word, {
        to: targetLang,
        contextTitle: sentence ? sentence.slice(0, 300) : undefined,
      }),
      options.includePhonetics === false || !deps.http
        ? Promise.resolve<DictionaryPhonetic>({})
        : fetchPhonetics(word, deps.http, deps.logger),
    ]);

    if (!translation.ok) return translation;
    const meaning = cleanMeaning(translation.value, word);
    if (!meaning) {
      return err(AppError.parse('No meaning returned', { code: 'EMPTY_MEANING' }));
    }

    const result: WordLookupResult = {
      word,
      lemma,
      meaning,
      phoneticUs: phonetic.us,
      phoneticUk: phonetic.uk,
      fromCache: false,
    };
    await saveCached(key, {
      meaning: result.meaning,
      phoneticUs: result.phoneticUs,
      phoneticUk: result.phoneticUk,
    });
    return ok(result);
  };

  return { lookup };
}
