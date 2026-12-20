import { loadCached, saveCached } from './storage';
import { translateTexts } from './translate';
import { tr } from './i18n';
import { deriveLemma, normalizeWord } from './vocabulary';

/**
 * F-01：字幕长按取词。翻译统一走 translateTexts（引擎链 / 限流 / 缓存），
 * 结果按目标语言 + 归一化单词缓存 30 天；音标来自可选公共词典，失败时忽略。
 */

export const WORD_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const WORD_CACHE_PREFIX = 'words:v1:';

export type WordLookupResult = {
  word: string;
  lemma: string;
  meaning: string;
  phoneticUs?: string;
  phoneticUk?: string;
  fromCache: boolean;
};

type CachedWord = Omit<WordLookupResult, 'fromCache'> & { at?: number };

export function wordCacheKey(word: string, targetLang: string): string {
  return `${WORD_CACHE_PREFIX}${normalizeWord(targetLang || 'zh-CN')}:${normalizeWord(word)}`;
}

export function isEnglishWordToken(value: string): boolean {
  return /^[A-Za-z][A-Za-z'’-]*$/.test(String(value ?? '').trim());
}

export function cleanMeaning(value: string, word: string): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  // 单字直译偶尔会带上原词或引号；保留译文，仅清理多余换行。
  return text.replace(/\s*\n+\s*/g, '；').trim() || word;
}

type DictionaryPhonetic = { us?: string; uk?: string };

export function parseDictionaryPhonetics(payload: unknown): DictionaryPhonetic {
  const result: DictionaryPhonetic = {};
  if (!Array.isArray(payload)) return result;
  for (const entry of payload) {
    const phonetics = (entry as { phonetics?: unknown })?.phonetics;
    if (!Array.isArray(phonetics)) continue;
    for (const item of phonetics) {
      const raw = item as { text?: unknown; audio?: unknown };
      const text = typeof raw?.text === 'string' ? raw.text.trim() : '';
      if (!text) continue;
      const audio = typeof raw?.audio === 'string' ? raw.audio.toLowerCase() : '';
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
  fetcher: typeof fetch = fetch
): Promise<DictionaryPhonetic> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetcher(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
      { signal: controller.signal }
    );
    if (!response.ok) return {};
    return parseDictionaryPhonetics(await response.json());
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

export type LookupWordOptions = {
  targetLang?: string;
  force?: boolean;
  includePhonetics?: boolean;
  fetcher?: typeof fetch;
  translate?: typeof translateTexts;
};

export async function lookupWord(
  rawWord: string,
  sentence: string,
  options: LookupWordOptions = {}
): Promise<WordLookupResult> {
  const word = normalizeWord(rawWord);
  if (!word) throw new Error(tr('不是有效的英文单词'));
  const targetLang = options.targetLang ?? 'zh-CN';
  const lemma = deriveLemma(word) || word;

  if (!options.force) {
    const cached = await loadCached<CachedWord>(
      wordCacheKey(word, targetLang),
      WORD_CACHE_TTL_MS
    );
    if (cached?.meaning) {
      return { ...cached, word, lemma, fromCache: true };
    }
  }

  const translate = options.translate ?? translateTexts;
  const [translation, phonetic] = await Promise.all([
    translate([word], {
      to: targetLang,
      contextTitle: sentence ? sentence.slice(0, 300) : undefined,
    }),
    options.includePhonetics === false
      ? Promise.resolve<DictionaryPhonetic>({})
      : fetchPhonetics(word, options.fetcher),
  ]);

  const rawMeaning = translation?.texts?.[0] ?? '';
  const meaning = cleanMeaning(rawMeaning, word);
  if (!meaning) throw new Error(tr('没有获取到释义，请检查网络后重试'));

  const result: WordLookupResult = {
    word,
    lemma,
    meaning,
    phoneticUs: phonetic.us,
    phoneticUk: phonetic.uk,
    fromCache: false,
  };
  await saveCached(wordCacheKey(word, targetLang), {
    word: result.word,
    lemma: result.lemma,
    meaning: result.meaning,
    phoneticUs: result.phoneticUs,
    phoneticUk: result.phoneticUk,
  });
  return result;
}