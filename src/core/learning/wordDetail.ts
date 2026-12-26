import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, type Result } from '../foundation/result';
import { normalizeWord } from './vocabulary';

/**
 * F-13: AI word detail (roots / collocations / examples). The AI completion
 * call is injected as a port so the learning module stays independent of the
 * translation module; app-shell wires it to translation's `createAiCompletion`.
 */

export const WORD_AI_CACHE_PREFIX = 'word-ai:v1:';
export const WORD_AI_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type WordDetailResult = {
  detail: string;
  fromCache: boolean;
};

export type WordDetailOptions = {
  targetLang?: string;
  force?: boolean;
};

export type WordDetailCompletePort = (request: {
  system: string;
  user: string;
  temperature?: number;
}) => Promise<Result<string, AppError>>;

export type WordDetailDeps = {
  kv: KeyValueStore;
  complete: WordDetailCompletePort;
  hasProvider: () => Promise<boolean>;
  clock?: Clock;
  logger?: Logger;
  ttlMs?: number;
};

export type WordDetail = {
  hasProvider(): Promise<boolean>;
  hasCached(word: string, targetLang?: string): Promise<boolean>;
  explain(
    word: string,
    sentence: string,
    meaning: string,
    options?: WordDetailOptions,
  ): Promise<Result<WordDetailResult, AppError>>;
};

export function wordAiCacheKey(word: string, targetLang = 'zh-CN'): string {
  return `${WORD_AI_CACHE_PREFIX}${normalizeWord(targetLang)}:${normalizeWord(word)}`;
}

export function buildWordDetailSystemPrompt(targetLang = 'zh-CN'): string {
  return [
    `你是英语词汇老师。请用${targetLang === 'zh-CN' ? '简体中文' : targetLang}讲解用户给出的英文单词在当前句子中的含义。`,
    '固定输出四段，每段一行或短列表：',
    '1. 词根词缀（没有就写“无明确词根”）',
    '2. 常见搭配（3 个）',
    '3. 例句（2 个英文例句，各附中文翻译）',
    '4. 记忆提示（一句话）',
    '不要输出 Markdown 代码块，不要复述用户输入，控制在 220 字以内。',
  ].join('\n');
}

export function buildWordDetailUserPrompt(word: string, sentence: string, meaning: string): string {
  return JSON.stringify({
    word: normalizeWord(word),
    sentence: sentence ?? '',
    meaning: meaning ?? '',
  });
}

export function createWordDetail(deps: WordDetailDeps): WordDetail {
  const clock = deps.clock ?? systemClock;
  const ttl = deps.ttlMs ?? WORD_AI_CACHE_TTL_MS;

  const loadCachedDetail = async (key: string): Promise<string | null> => {
    try {
      const entry = await deps.kv.get<{ at?: unknown; value?: unknown }>(key);
      if (!entry || typeof entry.at !== 'number' || !entry.at) return null;
      if (clock.now() - entry.at > ttl) {
        void deps.kv.delete(key).catch((error: unknown) => {
          deps.logger?.warn('word detail cache stale delete failed', { key }, error);
        });
        return null;
      }
      if (!entry.value || typeof entry.value !== 'object') return null;
      const detail = (entry.value as { detail?: unknown }).detail;
      return typeof detail === 'string' && detail ? detail : null;
    } catch (error) {
      deps.logger?.warn('word detail cache read failed', { key }, error);
      return null;
    }
  };

  const saveCachedDetail = async (key: string, detail: string): Promise<void> => {
    try {
      await deps.kv.set(key, { at: clock.now(), value: { detail } });
    } catch (error) {
      deps.logger?.warn('word detail cache write failed', { key }, error);
    }
  };

  return {
    async hasProvider() {
      try {
        return await deps.hasProvider();
      } catch (error) {
        deps.logger?.warn('word detail provider check failed', undefined, error);
        return false;
      }
    },

    async hasCached(word, targetLang = 'zh-CN') {
      const normalized = normalizeWord(word);
      if (!normalized) return false;
      return (await loadCachedDetail(wordAiCacheKey(normalized, targetLang))) !== null;
    },

    async explain(word, sentence, meaning, options = {}) {
      const normalized = normalizeWord(word);
      if (!normalized) {
        return err(AppError.parse('Not a valid English word', { code: 'INVALID_WORD' }));
      }
      const targetLang = options.targetLang ?? 'zh-CN';
      const key = wordAiCacheKey(normalized, targetLang);
      if (!options.force) {
        const cached = await loadCachedDetail(key);
        if (cached) return ok({ detail: cached, fromCache: true });
      }
      const response = await deps.complete({
        system: buildWordDetailSystemPrompt(targetLang),
        user: buildWordDetailUserPrompt(normalized, sentence, meaning),
        temperature: 0.1,
      });
      if (!response.ok) return response;
      const detail = String(response.value ?? '').trim();
      if (!detail) {
        return err(AppError.parse('AI returned empty word detail', { code: 'AI_EMPTY_CONTENT' }));
      }
      await saveCachedDetail(key, detail);
      return ok({ detail, fromCache: false });
    },
  };
}
