import { getSecret } from '../secrets';
import { loadCached, saveCached } from '../storage';
import { getSettings } from '../store';
import type { Cue, ProviderId } from '../types';
import { hashString } from '../utils';
import {
  aiRawCompletion,
  deepseekConfig,
  openaiConfig,
  openrouterConfig,
  siliconflowConfig,
  type AiConfig,
} from './ai';
import { isAiProvider } from './config';
import { getActiveOpenAiKey } from './credentials';

/** Same lifetime as the source caption cache. */
const AI_SEGMENTATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_BATCH_CHARS = 1400;
const MAX_BATCH_SENTENCES = 10;
const MAX_CARDS_PER_SENTENCE = 4;

export type AiSegmentationPlan = Array<string[] | null>;

const SEGMENTATION_SYSTEM_PROMPT = [
  'You segment English video subtitles into short, natural reading cards.',
  'Input is a JSON array of complete subtitle sentences.',
  'For each sentence, split it into 1 to 3 cards at natural clause or phrase boundaries.',
  'Prefer a comma that separates clauses, or a boundary before/after a complete phrase.',
  'Never cut inside a noun phrase, between an article/possessive and its noun, between a preposition and its object, or inside a fixed expression.',
  'Keep every original word, punctuation mark and the original order. Do not rewrite, translate, summarize, add or remove words.',
  'Each inner array must contain exact substrings of its sentence; joining them with spaces must reproduce the sentence.',
  'Return ONLY a JSON array of arrays of strings, with the same number of outer items and in the same order as the input.',
  'No markdown, no explanations, no extra keys.',
].join(' ');

function normalizeText(value: string): string {
  return String(value ?? '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function compactText(value: string): string {
  return normalizeText(value).replace(/\s+/gu, '');
}

function cacheKey(videoId: string, trackKey: string, cues: Cue[]): string {
  const signature = hashString(cues.map((cue) => normalizeText(cue.text)).join('\n'));
  return `ai-seg:v1:${videoId}:${trackKey}:${signature}`;
}

async function availableAiConfigs(): Promise<AiConfig[]> {
  const settings = getSettings();
  const timeout = Math.max(settings.requestTimeoutMs, 20000);
  const order: ProviderId[] = [];
  const add = (provider: string) => {
    if (isAiProvider(provider as ProviderId)) {
      const id = provider as ProviderId;
      if (!order.includes(id)) order.push(id);
    }
  };

  // Prefer the engine the user explicitly selected, then the configured paid
  // fallback order, then every remaining AI engine that has a saved key.
  add(settings.provider);
  for (const provider of settings.autoPaidOrder ?? []) add(String(provider));
  for (const provider of ['deepseek', 'siliconflow', 'openrouter', 'openai']) {
    add(provider);
  }

  const configs: AiConfig[] = [];
  for (const provider of order) {
    if (provider === 'openai') {
      const key = await getActiveOpenAiKey(settings);
      if (key) {
        configs.push(
          openaiConfig(
            key,
            settings.openaiBaseUrl,
            settings.openaiModel,
            timeout
          )
        );
      }
      continue;
    }
    const key = await getSecret(provider);
    if (!key) continue;
    if (provider === 'deepseek') {
      configs.push(
        deepseekConfig(
          key,
          settings.deepseekModel,
          timeout,
          settings.deepseekThinking
        )
      );
    } else if (provider === 'siliconflow') {
      configs.push(siliconflowConfig(key, settings.siliconflowModel, timeout));
    } else if (provider === 'openrouter') {
      configs.push(openrouterConfig(key, settings.openrouterModel, timeout));
    }
  }
  return configs;
}

function parseSegmentationResponse(
  content: string,
  originals: string[]
): AiSegmentationPlan {
  const cleaned = content
    .replace(/^\s*```(?:json)?/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start < 0 || end <= start) {
    throw new Error('AI 断句返回格式无效');
  }
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed) || parsed.length !== originals.length) {
    throw new Error('AI 断句返回条数不匹配');
  }

  return parsed.map((item, index) => {
    const original = normalizeText(originals[index]);
    const rawChunks = Array.isArray(item) ? item : [item];
    const chunks = rawChunks
      .map((chunk) => normalizeText(String(chunk ?? '')))
      .filter(Boolean);
    if (
      !chunks.length ||
      chunks.length > MAX_CARDS_PER_SENTENCE ||
      chunks.some((chunk) => chunk.length < 2) ||
      compactText(chunks.join('')) !== compactText(original)
    ) {
      // Invalid/mismatched sentence: let the local smart splitter handle this
      // cue instead of showing broken or overlapping subtitles.
      return null;
    }
    return chunks;
  });
}

async function requestBatch(
  config: AiConfig,
  originals: string[],
  contextTitle?: string
): Promise<AiSegmentationPlan> {
  const system = contextTitle
    ? `${SEGMENTATION_SYSTEM_PROMPT} Video title for context: ${contextTitle}`
    : SEGMENTATION_SYSTEM_PROMPT;
  const content = await aiRawCompletion(
    config,
    system,
    JSON.stringify(originals),
    0.1
  );
  return parseSegmentationResponse(content, originals);
}

/**
 * Only request-specific failures are worth retrying with a smaller batch.
 * Auth, rate-limit and network failures would otherwise multiply into a burst
 * of doomed requests as the recursive split walks every sentence.
 */
function shouldSplitSegmentationError(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status;
  if (typeof status === 'number') {
    return status === 408 || status === 413 || status >= 500;
  }
  const name = (error as { name?: unknown })?.name;
  if (name === 'HttpTimeoutError' || name === 'TimeoutError' || name === 'AbortError') {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/timeout|timed out|aborted|超时/i.test(message)) return true;
  if (error instanceof SyntaxError) return true;
  return /返回格式无效|条数不匹配|返回空内容/.test(message);
}

async function segmentBatch(
  config: AiConfig,
  originals: string[],
  contextTitle?: string
): Promise<AiSegmentationPlan> {
  try {
    return await requestBatch(config, originals, contextTitle);
  } catch (error) {
    if (originals.length > 1 && shouldSplitSegmentationError(error)) {
      // A malformed or oversized batch is split in half once per level, so a
      // single bad sentence cannot force the whole video back to local mode.
      const middle = Math.ceil(originals.length / 2);
      const head = await segmentBatch(
        config,
        originals.slice(0, middle),
        contextTitle
      );
      const tail = await segmentBatch(
        config,
        originals.slice(middle),
        contextTitle
      );
      return [...head, ...tail];
    }
    if (originals.length <= 1) {
      return originals.map(() => null);
    }
    throw error;
  }
}

function batches(cues: Cue[]): Array<{ indices: number[]; texts: string[] }> {
  const result: Array<{ indices: number[]; texts: string[] }> = [];
  let indices: number[] = [];
  let texts: string[] = [];
  let chars = 0;
  cues.forEach((cue, index) => {
    const text = normalizeText(cue.text);
    if (!text) return;
    if (
      texts.length >= MAX_BATCH_SENTENCES ||
      (texts.length > 0 && chars + text.length > MAX_BATCH_CHARS)
    ) {
      result.push({ indices, texts });
      indices = [];
      texts = [];
      chars = 0;
    }
    indices.push(index);
    texts.push(text);
    chars += text.length;
  });
  if (texts.length) result.push({ indices, texts });
  return result;
}

export async function createAiSegmentationPlan(
  cues: Cue[],
  contextTitle?: string
): Promise<AiSegmentationPlan | null> {
  if (!cues.length) return null;
  const configs = await availableAiConfigs();
  if (!configs.length) return null;
  const plan: AiSegmentationPlan = cues.map(() => null);
  const groups = batches(cues);

  for (const config of configs) {
    let succeeded = false;
    try {
      for (const group of groups) {
        const segmented = await segmentBatch(
          config,
          group.texts,
          contextTitle
        );
        group.indices.forEach((cueIndex, position) => {
          plan[cueIndex] = segmented[position] ?? null;
        });
      }
      succeeded = plan.some((chunks) => Array.isArray(chunks));
    } catch {
      succeeded = false;
    }
    if (succeeded) return plan;
  }
  return null;
}

export async function getAiSegmentationPlan(
  videoId: string,
  trackKey: string,
  cues: Cue[],
  contextTitle?: string
): Promise<AiSegmentationPlan | null> {
  if (!videoId || !trackKey || !cues.length) return null;
  const key = cacheKey(videoId, trackKey, cues);
  const cached = await loadCached<AiSegmentationPlan>(
    key,
    AI_SEGMENTATION_TTL_MS
  );
  if (Array.isArray(cached) && cached.length === cues.length) return cached;

  const plan = await createAiSegmentationPlan(cues, contextTitle);
  if (plan) void saveCached(key, plan);
  return plan;
}