import { tr } from './i18n';
import { resolveRequestTimeoutMs } from './requestTimeout';
import { getSecret } from './secrets';
import { getSettings } from './store';
import { loadCached, saveCached } from './storage';
import {
  aiRawCompletion,
  deepseekConfig,
  openaiConfig,
  openrouterConfig,
  siliconflowConfig,
} from './translate/ai';
import type { AiConfig } from './translate/ai';
import { getActiveOpenAiKey } from './translate/credentials';
import { activeOpenAiProfile } from './translate/openaiProfiles';
import { resolveWordDetailProviderOrder } from './translate/autoOrder';
import { normalizeWord } from './vocabulary';

/** F-13：AI 详解单词（词根词缀 / 例句 / 搭配），复用 AI 聊天链接口与限流门。 */
export const WORD_AI_CACHE_PREFIX = 'word-ai:v1:';
export const WORD_AI_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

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

export function buildWordDetailUserPrompt(
  word: string,
  sentence: string,
  meaning: string
): string {
  return JSON.stringify({
    word: normalizeWord(word),
    sentence: sentence ?? '',
    meaning: meaning ?? '',
  });
}

export type WordDetailOptions = {
  targetLang?: string;
  force?: boolean;
  complete?: typeof aiRawCompletion;
};

async function resolveAiConfig(): Promise<AiConfig | null> {
  const settings = getSettings();
  const timeout = resolveRequestTimeoutMs(settings);
  const order = resolveWordDetailProviderOrder(settings);
  for (const provider of order) {
    try {
      if (provider === 'deepseek') {
        const key = await getSecret('deepseek');
        if (key) return deepseekConfig(key, settings.deepseekModel, timeout, settings.deepseekThinking);
      } else if (provider === 'siliconflow') {
        const key = await getSecret('siliconflow');
        if (key) return siliconflowConfig(key, settings.siliconflowModel, timeout);
      } else if (provider === 'openrouter') {
        const key = await getSecret('openrouter');
        if (key) return openrouterConfig(key, settings.openrouterModel, timeout);
      } else if (provider === 'openai') {
        const key = await getActiveOpenAiKey(settings);
        const profile = activeOpenAiProfile(settings);
        if (key) {
          return openaiConfig(key, profile.baseUrl, profile.model, timeout);
        }
      }
    } catch {
      // 某个 key 读取失败时继续试下一个引擎。
    }
  }
  return null;
}

export async function hasAiWordDetailProvider(): Promise<boolean> {
  return (await resolveAiConfig()) !== null;
}

export async function hasCachedWordAiDetail(
  word: string,
  targetLang = 'zh-CN'
): Promise<boolean> {
  const normalized = normalizeWord(word);
  if (!normalized) return false;
  const cached = await loadCached<{ detail?: string }>(
    wordAiCacheKey(normalized, targetLang),
    WORD_AI_CACHE_TTL_MS
  );
  return Boolean(cached?.detail);
}

export async function explainWordWithAi(
  word: string,
  sentence: string,
  meaning: string,
  options: WordDetailOptions = {}
): Promise<{ detail: string; fromCache: boolean }> {
  const normalized = normalizeWord(word);
  if (!normalized) throw new Error(tr('不是有效的英文单词'));
  const targetLang = options.targetLang ?? 'zh-CN';
  const cacheKey = wordAiCacheKey(normalized, targetLang);
  if (!options.force) {
    const cached = await loadCached<{ detail?: string }>(
      cacheKey,
      WORD_AI_CACHE_TTL_MS
    );
    if (cached?.detail) return { detail: cached.detail, fromCache: true };
  }
  const config = await resolveAiConfig();
  if (!config) throw new Error(tr('未配置 AI 引擎 Key，请先在翻译设置中填写 DeepSeek / OpenAI 等 Key'));
  const complete = options.complete ?? aiRawCompletion;
  const detail = await complete(
    config,
    buildWordDetailSystemPrompt(targetLang),
    buildWordDetailUserPrompt(normalized, sentence, meaning)
  );
  const trimmed = String(detail ?? '').trim();
  if (!trimmed) throw new Error(tr('AI 没有返回解析内容'));
  await saveCached(cacheKey, { detail: trimmed });
  return { detail: trimmed, fromCache: false };
}