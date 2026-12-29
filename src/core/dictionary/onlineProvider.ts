import { readJsonResponse, type HttpClient } from '../foundation/http';
import type { Logger } from '../foundation/log';
import { normalizeDictionaryToken } from './localLookup';
import { type DictionaryProvider, type OnlineDictionaryEntry } from './types';

export const FREE_DICTIONARY_API_BASE = 'https://api.dictionaryapi.dev/api/v2/entries/en/';
export const FREE_DICTIONARY_TIMEOUT_MS = 2500;

const MAX_SENSES = 8;

type FreeDictionaryDefinition = {
  definition?: unknown;
  example?: unknown;
  synonyms?: unknown;
};

type FreeDictionaryMeaning = {
  partOfSpeech?: unknown;
  definitions?: FreeDictionaryDefinition[];
  synonyms?: unknown;
};

type FreeDictionaryEntry = {
  word?: unknown;
  phonetics?: Array<{ text?: unknown; audio?: unknown }>;
  meanings?: FreeDictionaryMeaning[];
};

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const s = asString(item);
    if (s) out.push(s);
  }
  return out;
}

function isUsAudio(audio: string): boolean {
  return /(?:^|[-_/])us(?:[._-]|$)/.test(audio);
}

function isUkAudio(audio: string): boolean {
  return /(?:^|[-_/])uk(?:[._-]|$)/.test(audio);
}

/**
 * 解析免费词典 API（dictionaryapi.dev，数据源为 WordNet/Wiktionary）的返回体。
 * 返回体属于不可信外部数据：结构不符时返回 null，绝不抛错。
 */
export function parseFreeDictionaryApi(payload: unknown): OnlineDictionaryEntry | null {
  if (!Array.isArray(payload) || payload.length === 0) return null;

  const phonetics: Array<{ text?: unknown; audio?: unknown }> = [];
  const senses: OnlineDictionaryEntry['senses'] = [];
  const tags = new Set<string>();
  let word: string | undefined;

  for (const entry of payload) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as FreeDictionaryEntry;
    word ??= asString(record.word);
    if (Array.isArray(record.phonetics)) phonetics.push(...record.phonetics);
    if (!Array.isArray(record.meanings)) continue;
    for (const meaning of record.meanings) {
      if (!meaning || typeof meaning !== 'object') continue;
      const pos = asString(meaning.partOfSpeech);
      if (pos) tags.add(pos);
      const meaningSynonyms = stringList(meaning.synonyms);
      if (!Array.isArray(meaning.definitions)) continue;
      for (const definition of meaning.definitions) {
        if (!definition || typeof definition !== 'object') continue;
        const definitionText = asString(definition.definition);
        if (!definitionText) continue;
        const definitionSynonyms = stringList(definition.synonyms);
        const sense: OnlineDictionaryEntry['senses'][number] = {
          pos,
          definition: definitionText,
        };
        const example = asString(definition.example);
        if (example) sense.example = example;
        const synonyms = [...new Set([...definitionSynonyms, ...meaningSynonyms])];
        if (synonyms.length > 0) sense.synonyms = synonyms;
        senses.push(sense);
        if (senses.length >= MAX_SENSES) break;
      }
      if (senses.length >= MAX_SENSES) break;
    }
  }

  if (!word && senses.length === 0 && phonetics.length === 0) return null;

  const texts = phonetics.map((item) => asString(item.text)).filter((t): t is string => Boolean(t));
  const audios = phonetics
    .map((item) => asString(item.audio))
    .filter((a): a is string => Boolean(a));

  return {
    word: word ?? '',
    phoneticUs: texts[0],
    phoneticUk: texts[1],
    audioUs: audios.find(isUsAudio),
    audioUk: audios.find(isUkAudio),
    tags: [...tags],
    senses,
    source: 'free-dictionary-api',
  };
}

export function createFreeDictionaryProvider(options: {
  http: HttpClient;
  logger?: Logger;
  timeoutMs?: number;
  baseUrl?: string;
}): DictionaryProvider {
  const http = options.http;
  const logger = options.logger;
  const timeoutMs = options.timeoutMs ?? FREE_DICTIONARY_TIMEOUT_MS;
  const baseUrl = options.baseUrl ?? FREE_DICTIONARY_API_BASE;

  return {
    async lookup(rawWord: string): Promise<OnlineDictionaryEntry | null> {
      const word = normalizeDictionaryToken(rawWord);
      if (!word) return null;
      try {
        const response = await http.request(`${baseUrl}${encodeURIComponent(word)}`, {
          method: 'GET',
          timeoutMs,
        });
        if (response.status === 404 || response.status !== 200) return null;
        const payload = await readJsonResponse<unknown>(response);
        return parseFreeDictionaryApi(payload);
      } catch (error) {
        logger?.debug('dictionary online lookup failed', { word, error: String(error) });
        return null;
      }
    },
  };
}
