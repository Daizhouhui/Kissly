import { AppError, ok, systemClock, type Result } from '../../foundation';
import { activeOpenAiProfile, openaiBaseUrlError } from '../openaiEndpoints';
import { getActiveOpenAiKey } from '../apiKeys';
import { errorStatus, httpStatusError, isTimeoutError, toTranslationError } from '../errors';
import type {
  AiProviderId,
  TranslateOptions,
  TranslationEngine,
  TranslationSettings,
} from '../types';
import { resolveEngineTimeout, waitMs, type EngineDeps } from './shared';

export type AiConfig = {
  id: string;
  /** Gate identity for the per-engine throttle; `id` is a display name. */
  provider: AiProviderId;
  url: string;
  key: string;
  model: string;
  timeoutMs: number;
  /** Provider-specific headers merged after the shared JSON/auth headers. */
  extraHeaders?: Record<string, string>;
  /** DeepSeek thinking toggle; omitted leaves the provider default untouched. */
  thinking?: 'enabled' | 'disabled';
};

export type AiRuntimeDeps = Pick<EngineDeps, 'http' | 'gate' | 'clock' | 'logger'>;

const LANG_NAMES: Record<string, string> = {
  'zh-CN': 'Simplified Chinese',
  'zh-TW': 'Traditional Chinese',
  en: 'English',
  ja: 'Japanese',
  ko: 'Korean',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
};

const RETRY_DELAY_MS = 400;
/**
 * One subtitle batch may get this much extra time after its first request
 * times out. It lets us split the lines without recreating the old
 * 20s + 20s + split-batch wait.
 */
const SPLIT_GRACE_MS = 8000;
const MIN_SPLIT_BUDGET_MS = 1500;
/**
 * A model that merges or omits a line will often do the same for a smaller
 * batch. Three halvings are enough to reach 1-2 lines from a 12-line batch
 * without turning a persistent failure into dozens of requests.
 */
const MAX_COUNT_MISMATCH_DEPTH = 3;

export function systemPrompt(to: string, contextTitle?: string): string {
  const language = LANG_NAMES[to] ?? to;
  return [
    'You are a professional subtitle translator.',
    `Translate every input line into ${language}.`,
    'Keep the original meaning, tone, names and numbers accurate.',
    'The input is a JSON array of subtitle strings. Treat each element as one independent subtitle line.',
    'Never merge adjacent lines, split one line into several entries, omit a line or add a line, even when the lines form a sentence together.',
    'If an input element is empty, keep an empty string at the same position in the output.',
    contextTitle ? `Video title for context: ${contextTitle}` : '',
    'Return ONLY a JSON array of strings, with exactly the same number of items and in the same order as the input array.',
    'No markdown, no explanations, no extra keys.',
  ]
    .filter(Boolean)
    .join(' ');
}

export function stripFence(content: string): string {
  return content
    .replace(/^\s*```(?:json)?/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

export type ParsedArray = {
  values: string[] | null;
  count: number;
};

export function parseArray(
  content: string,
  expected: number,
  logger?: { debug(message: string, data?: Record<string, unknown>): void },
): ParsedArray {
  const cleaned = stripFence(content);
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  let parsedCount = 0;
  let jsonArrayParsed = false;
  if (start >= 0 && end > start) {
    try {
      const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
      if (Array.isArray(parsed)) {
        jsonArrayParsed = true;
        const values = parsed.map((item) => String(item ?? ''));
        parsedCount = values.length;
        if (values.length === expected) return { values, count: values.length };
      }
    } catch (error) {
      logger?.debug('ai array parse fallback to line parsing', { error: String(error) });
    }
  }
  // A JSON array that parsed but does not match the expected line count is a
  // deterministic count mismatch: re-aligning it by splitting prose lines would
  // attach the wrong translation to a cue. Only fall back to line splitting when
  // the response carried no parseable JSON array at all.
  if (jsonArrayParsed) return { values: null, count: parsedCount };
  const lines = cleaned
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s*(?:[-*]|\d+[.)])\s*/, '')
        .replace(/^["']|["'],?$/g, '')
        .trim(),
    )
    .filter(Boolean);
  if (lines.length === expected) return { values: lines, count: lines.length };
  return { values: null, count: parsedCount || lines.length };
}

function timeoutError(id: string): AppError {
  return AppError.network(`${id} translation batch timed out`, {
    code: 'ETIMEDOUT',
    retryable: true,
    details: { status: 408 },
  });
}

function countMismatchError(id: string, expected: number, received: number): AppError {
  return AppError.parse(`${id} returned ${received} items for ${expected} inputs`, {
    code: 'AI_COUNT_MISMATCH',
  });
}

export function shouldRetryAiError(error: unknown): boolean {
  // A timeout must be split immediately, never replayed unchanged. A count
  // mismatch is also deterministic: replaying the same 12 lines usually
  // reproduces the same merge/omission. 429 and other 4xx errors need the
  // caller/provider chain to decide what is next.
  if (isTimeoutError(error)) return false;
  if (error instanceof AppError && error.code === 'AI_COUNT_MISMATCH') return false;
  const status = errorStatus(error);
  if (status === undefined) return true;
  return status >= 500;
}

export function shouldSplitAiError(error: unknown): boolean {
  if (isTimeoutError(error)) return true;
  if (error instanceof AppError && error.code === 'AI_COUNT_MISMATCH') return true;
  const status = errorStatus(error);
  if (status === undefined) return true;
  return status === 408 || status >= 500;
}

function extractContent(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const record = data as { choices?: unknown; output?: unknown; result?: unknown };
  const choices = Array.isArray(record.choices) ? record.choices : [];
  const first = choices[0] as { message?: { content?: unknown } } | undefined;
  const messageContent = first?.message?.content;
  if (typeof messageContent === 'string') return messageContent;
  const output = record.output as { text?: unknown } | undefined;
  if (output && typeof output.text === 'string') return output.text;
  if (typeof record.result === 'string') return record.result;
  return '';
}

async function chat(
  config: AiConfig,
  texts: string[],
  to: string,
  deadline: number,
  deps: AiRuntimeDeps,
  contextTitle?: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const clock = deps.clock ?? systemClock;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const remaining = deadline - clock.now();
    if (remaining < MIN_SPLIT_BUDGET_MS) {
      throw timeoutError(config.id);
    }
    try {
      const response = await deps.gate.withProviderGate(
        config.provider,
        () =>
          deps.http.request(config.url, {
            method: 'POST',
            timeoutMs: Math.max(1, Math.min(config.timeoutMs, remaining)),
            signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${config.key}`,
              Accept: 'application/json',
              ...(config.extraHeaders ?? {}),
            },
            body: {
              model: config.model,
              temperature: 0.2,
              stream: false,
              ...(config.thinking ? { thinking: { type: config.thinking } } : {}),
              messages: [
                { role: 'system', content: systemPrompt(to, contextTitle) },
                { role: 'user', content: JSON.stringify(texts) },
              ],
            },
          }),
        signal,
      );
      if (response.status < 200 || response.status >= 300) {
        throw httpStatusError(config.id, response.status, response.text);
      }
      let data: unknown;
      try {
        data = JSON.parse(response.text);
      } catch (error) {
        throw AppError.parse(`${config.id} returned malformed JSON`, {
          code: 'PARSE_ERROR',
          cause: error,
        });
      }
      const content = extractContent(data);
      if (!content.trim()) {
        throw AppError.parse(`${config.id} returned empty content`, { code: 'AI_EMPTY_CONTENT' });
      }
      const parsed = parseArray(content, texts.length, deps.logger);
      if (!parsed.values) {
        throw countMismatchError(config.id, texts.length, parsed.count);
      }
      lastError = null;
      return parsed.values;
    } catch (error) {
      lastError = toTranslationError(error);
      if (!shouldRetryAiError(lastError) || attempt >= 1) break;
      const pause = Math.min(
        RETRY_DELAY_MS * (attempt + 1),
        Math.max(0, deadline - clock.now() - MIN_SPLIT_BUDGET_MS),
      );
      await waitMs(pause, clock);
    }
  }
  throw lastError;
}

export function splitAiBatches(texts: string[], maxChars = 1600, maxItems = 18): string[][] {
  const result: string[][] = [];
  let current: string[] = [];
  let chars = 0;
  for (const text of texts) {
    if (current.length >= maxItems || (current.length && chars + text.length > maxChars)) {
      result.push(current);
      current = [];
      chars = 0;
    }
    current.push(text);
    chars += text.length;
  }
  if (current.length) result.push(current);
  return result;
}

type AiWorkItem = {
  lo: number;
  hi: number;
  allowSplit: boolean;
  splitDepth: number;
};

async function translateAiBatch(
  config: AiConfig,
  texts: string[],
  to: string,
  deadline: number,
  allowSplit: boolean,
  splitDepth: number,
  deps: AiRuntimeDeps,
  contextTitle?: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const clock = deps.clock ?? systemClock;
  const output = new Array<string>(texts.length).fill('');
  // Explicit worklist (iteration, not head/tail recursion). Each item keeps
  // its original index range so the assembled result stays in source order.
  const work: AiWorkItem[] = [{ lo: 0, hi: texts.length, allowSplit, splitDepth }];

  while (work.length) {
    const item = work.pop()!;
    const slice = texts.slice(item.lo, item.hi);
    let values: string[];
    try {
      values = await chat(config, slice, to, deadline, deps, contextTitle, signal);
    } catch (error) {
      const remaining = deadline - clock.now();
      const canSplit =
        item.allowSplit &&
        slice.length > 1 &&
        remaining >= MIN_SPLIT_BUDGET_MS &&
        shouldSplitAiError(error);
      if (!canSplit) throw error;
      // Timeouts and server errors split once. A count mismatch is allowed to
      // split again because the model may only respect the line count at a
      // smaller size; the depth cap keeps a broken model from fanning out.
      const canSplitAgain =
        error instanceof AppError &&
        error.code === 'AI_COUNT_MISMATCH' &&
        item.splitDepth < MAX_COUNT_MISMATCH_DEPTH;
      const splitAt = Math.ceil(slice.length / 2);
      // Push tail first so head pops first; the output array is indexed by
      // original position, so ordering does not depend on pop order.
      work.push({
        lo: item.lo + splitAt,
        hi: item.hi,
        allowSplit: canSplitAgain,
        splitDepth: canSplitAgain ? item.splitDepth + 1 : item.splitDepth,
      });
      work.push({
        lo: item.lo,
        hi: item.lo + splitAt,
        allowSplit: canSplitAgain,
        splitDepth: canSplitAgain ? item.splitDepth + 1 : item.splitDepth,
      });
      continue;
    }
    for (let index = 0; index < slice.length; index += 1) {
      output[item.lo + index] = values[index] ?? '';
    }
  }
  return output;
}

export async function aiTranslate(
  config: AiConfig,
  texts: string[],
  from: string,
  to: string,
  deps: AiRuntimeDeps,
  contextTitle?: string,
  signal?: AbortSignal,
): Promise<Result<string[]>> {
  if (!config.key) {
    return {
      ok: false,
      error: AppError.auth(`${config.id} API key is missing`, { code: 'MISSING_API_KEY' }),
    };
  }
  const clock = deps.clock ?? systemClock;
  const output: string[] = [];
  try {
    for (const batch of splitAiBatches(texts)) {
      // Budget belongs to one logical AI batch, not to the whole video, so a
      // multi-chunk title request is not capped by a single global deadline.
      const deadline = clock.now() + Math.max(config.timeoutMs, 8000) + SPLIT_GRACE_MS;
      output.push(
        ...(await translateAiBatch(
          config,
          batch,
          to,
          deadline,
          true,
          0,
          deps,
          contextTitle,
          signal,
        )),
      );
    }
    return ok(output);
  } catch (error) {
    return { ok: false, error: toTranslationError(error) };
  }
}

export async function aiRawCompletion(
  config: AiConfig,
  system: string,
  user: string,
  temperature: number,
  deps: AiRuntimeDeps,
  signal?: AbortSignal,
): Promise<Result<string, AppError>> {
  if (!config.key) {
    return {
      ok: false,
      error: AppError.auth(`${config.id} API key is missing`, { code: 'MISSING_API_KEY' }),
    };
  }
  try {
    const response = await deps.gate.withProviderGate(
      config.provider,
      () =>
        deps.http.request(config.url, {
          method: 'POST',
          timeoutMs: Math.max(20000, config.timeoutMs),
          signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.key}`,
            Accept: 'application/json',
            ...(config.extraHeaders ?? {}),
          },
          body: {
            model: config.model,
            temperature,
            stream: false,
            ...(config.thinking ? { thinking: { type: config.thinking } } : {}),
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
          },
        }),
      signal,
    );
    if (response.status < 200 || response.status >= 300) {
      return { ok: false, error: httpStatusError(config.id, response.status, response.text) };
    }
    let data: unknown;
    try {
      data = JSON.parse(response.text);
    } catch (error) {
      return {
        ok: false,
        error: AppError.parse(`${config.id} returned malformed JSON`, {
          code: 'PARSE_ERROR',
          cause: error,
        }),
      };
    }
    const content = extractContent(data);
    if (!content.trim()) {
      return {
        ok: false,
        error: AppError.parse(`${config.id} returned empty content`, {
          code: 'AI_EMPTY_CONTENT',
        }),
      };
    }
    return ok(stripFence(content));
  } catch (error) {
    return { ok: false, error: toTranslationError(error) };
  }
}

export function deepseekConfig(
  key: string,
  model: string,
  timeoutMs: number,
  thinking = false,
): AiConfig {
  return {
    id: 'DeepSeek',
    provider: 'deepseek',
    url: 'https://api.deepseek.com/chat/completions',
    key,
    model: model || 'deepseek-flash',
    timeoutMs,
    // Always explicit: the DeepSeek API enables thinking by default with
    // effort=high, which is slow and expensive for subtitle batches.
    thinking: thinking ? 'enabled' : 'disabled',
  };
}

export function siliconflowConfig(key: string, model: string, timeoutMs: number): AiConfig {
  return {
    id: 'SiliconFlow',
    provider: 'siliconflow',
    url: 'https://api.siliconflow.cn/v1/chat/completions',
    key,
    model: model || 'Qwen/Qwen3.5-9B',
    timeoutMs,
  };
}

export function openaiConfig(
  key: string,
  baseUrl: string,
  model: string,
  timeoutMs: number,
): AiConfig {
  const normalized = (baseUrl ?? '').trim().replace(/\/+$/, '');
  // Clearing the field falls back to the same defaults shown as placeholders;
  // otherwise the request becomes a relative "/chat/completions" URL.
  const base = normalized || 'https://api.openai.com/v1';
  const baseUrlError = openaiBaseUrlError(base);
  if (baseUrlError) {
    throw AppError.unknown(baseUrlError, { code: 'INVALID_BASE_URL' });
  }
  return {
    id: 'OpenAI',
    provider: 'openai',
    url: base.endsWith('/chat/completions') ? base : `${base}/chat/completions`,
    key,
    model: model || 'gpt-4o-mini',
    timeoutMs,
  };
}

export function openrouterConfig(key: string, model: string, timeoutMs: number): AiConfig {
  return {
    id: 'OpenRouter',
    provider: 'openrouter',
    url: 'https://openrouter.ai/api/v1/chat/completions',
    key,
    model: model || 'openai/gpt-4o-mini',
    timeoutMs,
    extraHeaders: {
      'HTTP-Referer': 'https://github.com/Daizhouhui/Kissly',
      'X-Title': 'Kissly',
    },
  };
}

async function readProviderKey(
  provider: AiProviderId,
  deps: EngineDeps,
  settings: TranslationSettings,
): Promise<string> {
  if (provider === 'openai') {
    return getActiveOpenAiKey(deps.secrets, settings);
  }
  return deps.secrets.getSecret(provider);
}

function buildConfig(
  provider: AiProviderId,
  key: string,
  settings: TranslationSettings,
  timeoutMs: number,
): AiConfig {
  switch (provider) {
    case 'deepseek':
      return deepseekConfig(key, settings.deepseekModel, timeoutMs, settings.deepseekThinking);
    case 'siliconflow':
      return siliconflowConfig(key, settings.siliconflowModel, timeoutMs);
    case 'openrouter':
      return openrouterConfig(key, settings.openrouterModel, timeoutMs);
    case 'openai': {
      const profile = activeOpenAiProfile(settings);
      return openaiConfig(key, profile.baseUrl, profile.model, timeoutMs);
    }
  }
}

export function createAiEngine(provider: AiProviderId, deps: EngineDeps): TranslationEngine {
  return {
    id: provider,
    async translate(texts: string[], opts: TranslateOptions) {
      if (!texts.length) return ok([]);
      const settings = deps.getSettings();
      const from = opts.from ?? settings.sourceLang;
      const to = opts.to ?? settings.targetLang;
      const timeoutMs = resolveEngineTimeout(settings, opts);
      const key = await readProviderKey(provider, deps, settings);
      if (!key) {
        return {
          ok: false,
          error: AppError.auth(`${provider} API key is missing`, { code: 'MISSING_API_KEY' }),
        };
      }
      let config: AiConfig;
      try {
        config = buildConfig(provider, key, settings, timeoutMs);
      } catch (error) {
        return { ok: false, error: toTranslationError(error) };
      }
      return aiTranslate(config, texts, from, to, deps, opts.contextTitle, opts.signal);
    },
  };
}
