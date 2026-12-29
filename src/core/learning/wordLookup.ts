import { systemClock, type Clock } from '../foundation/clock';
import type { HttpClient } from '../foundation/http';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, type Result } from '../foundation/result';
import {
  createFreeDictionaryProvider,
  lookupLocalEntry,
  mergeDictionaryCard,
  type DictionaryProvider,
  type DictionarySense,
  type OnlineDictionaryEntry,
} from '../dictionary';
import { deriveLemma, normalizeWord } from './vocabulary';

export type { DictionaryProvider } from '../dictionary';

/**
 * F-01: long-press word lookup. Translation is injected as a port (the
 * translation module owns engines, throttling and caching); results are cached
 * for 30 days by target language + normalized word.
 *
 * 查词 2A：本地精选开源词典为核心离线兜底，在线免费词典 API 补全音标/发音/
 * 词条；在线失败、超时或离线时优雅回落到本地词条，旧缓存记录保持可读。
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
  phoneticAudioUs?: string;
  phoneticAudioUk?: string;
  tags?: string[];
  senses?: DictionarySense[];
  localHit?: boolean;
  dataSource?: 'cache' | 'local' | 'online' | 'mixed';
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
  /** 可注入在线词典 provider；缺省时由 http 内部构建。 */
  dictionaryProvider?: DictionaryProvider;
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

/** 兼容旧版音标解析（旧测试与既有导出沿用）。 */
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

type CachedWord = {
  meaning: string;
  phoneticUs?: string;
  phoneticUk?: string;
  phoneticAudioUs?: string;
  phoneticAudioUk?: string;
  tags?: string[];
  senses?: DictionarySense[];
  localHit?: boolean;
};

function asStringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.filter(
    (item): item is string => typeof item === 'string' && item.trim().length > 0,
  );
  return items.length > 0 ? items : undefined;
}

function asSenseList(value: unknown): DictionarySense[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const senses: DictionarySense[] = [];
  for (const item of value) {
    // 旧缓存可能混入结构残缺的义项：跳过坏条目，保留其余有效义项，不整组丢弃。
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    if (typeof record.definition !== 'string' || !record.definition) continue;
    senses.push({
      pos: typeof record.pos === 'string' ? record.pos : undefined,
      definition: record.definition,
      example: typeof record.example === 'string' ? record.example : undefined,
      synonyms: asStringList(record.synonyms),
    });
  }
  return senses;
}

export function createWordLookup(deps: WordLookupDeps): WordLookup {
  const clock = deps.clock ?? systemClock;
  const ttl = deps.ttlMs ?? WORD_CACHE_TTL_MS;
  const provider =
    deps.dictionaryProvider ??
    (deps.http
      ? createFreeDictionaryProvider({ http: deps.http, logger: deps.logger })
      : undefined);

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
        phoneticAudioUs:
          typeof record.phoneticAudioUs === 'string' ? record.phoneticAudioUs : undefined,
        phoneticAudioUk:
          typeof record.phoneticAudioUk === 'string' ? record.phoneticAudioUk : undefined,
        tags: asStringList(record.tags),
        senses: asSenseList(record.senses),
        localHit: typeof record.localHit === 'boolean' ? record.localHit : undefined,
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
          phoneticAudioUs: cached.phoneticAudioUs,
          phoneticAudioUk: cached.phoneticAudioUk,
          tags: cached.tags,
          senses: cached.senses,
          localHit: cached.localHit,
          dataSource: 'cache',
        });
      }
    }

    const localEntry = lookupLocalEntry(word) ?? lookupLocalEntry(lemma);
    const onlineEntry =
      options.includePhonetics === false || !provider
        ? Promise.resolve<OnlineDictionaryEntry | null>(null)
        : provider.lookup(word);

    const [translation, online] = await Promise.all([
      deps.translate(word, {
        to: targetLang,
        contextTitle: sentence ? sentence.slice(0, 300) : undefined,
      }),
      onlineEntry,
    ]);

    // 翻译失败/空释义时回落到本地词条的中文释义；仍无释义才按原错误路径返回。
    let meaning: string;
    if (translation.ok) {
      meaning = cleanMeaning(translation.value, word);
    } else {
      meaning = localEntry?.translation ?? '';
    }
    if (!meaning) {
      if (translation.ok) {
        return err(AppError.parse('No meaning returned', { code: 'EMPTY_MEANING' }));
      }
      return translation;
    }

    const card = mergeDictionaryCard(localEntry, online);
    const dataSource: WordLookupResult['dataSource'] =
      localEntry && online ? 'mixed' : localEntry ? 'local' : 'online';

    const result: WordLookupResult = {
      word,
      lemma,
      meaning,
      phoneticUs: card.phoneticUs,
      phoneticUk: card.phoneticUk,
      fromCache: false,
      phoneticAudioUs: card.audioUs,
      phoneticAudioUk: card.audioUk,
      tags: card.tags.length > 0 ? card.tags : undefined,
      senses: card.senses.length > 0 ? card.senses : undefined,
      localHit: card.localHit || undefined,
      dataSource,
    };
    await saveCached(key, {
      meaning: result.meaning,
      phoneticUs: result.phoneticUs,
      phoneticUk: result.phoneticUk,
      phoneticAudioUs: result.phoneticAudioUs,
      phoneticAudioUk: result.phoneticAudioUk,
      tags: result.tags,
      senses: result.senses,
      localHit: result.localHit,
    });
    return ok(result);
  };

  return { lookup };
}
