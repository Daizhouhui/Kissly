import {
  AppError,
  err,
  ok,
  systemClock,
  type KeyValueStore,
  type Result,
} from '../foundation';
import { createAiCompletion, type AiCompletion } from './aiCompletion';
import { resolveSegmentationProvider } from './autoOrder';
import { createTranslationCache, type TranslationCache } from './cache';
import { stripFence } from './engines/ai';
import { splitByBudget, type EngineDeps } from './engines/shared';
import { errorStatus, isTimeoutError } from './errors';
import { hashString } from './hash';
import type { AiProviderId, RawCue } from './types';

/** Same lifetime as the source caption cache. */
export const AI_SEGMENTATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const AI_SEGMENTATION_CACHE_PREFIX = 'ai-seg:v1:';
export const SEGMENTATION_MAX_BATCH_CHARS = 1400;
export const SEGMENTATION_MAX_BATCH_SENTENCES = 10;
export const SEGMENTATION_MAX_CARDS_PER_SENTENCE = 4;

export type AiSegmentationPlan = Array<string[] | null>;

export const SEGMENTATION_SYSTEM_PROMPT = [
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

export function normalizeSegmentationText(value: string): string {
  return String(value ?? '')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function compactSegmentationText(value: string): string {
  return normalizeSegmentationText(value).replace(/\s+/gu, '');
}

export function segmentationCacheKey(videoId: string, trackKey: string, cues: RawCue[]): string {
  const signature = hashString(cues.map((cue) => normalizeSegmentationText(cue.text)).join('\n'));
  return `${AI_SEGMENTATION_CACHE_PREFIX}${videoId}:${trackKey}:${signature}`;
}

export function parseSegmentationResponse(
  content: string,
  originals: string[],
): Result<AiSegmentationPlan, AppError> {
  const cleaned = stripFence(content);
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start < 0 || end <= start) {
    return err(
      AppError.parse('AI segmentation response is not a JSON array', {
        code: 'AI_SEGMENTATION_INVALID_FORMAT',
      }),
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch (cause) {
    return err(
      AppError.parse('AI segmentation response is not valid JSON', {
        code: 'AI_SEGMENTATION_INVALID_FORMAT',
        cause,
      }),
    );
  }
  if (!Array.isArray(parsed) || parsed.length !== originals.length) {
    return err(
      AppError.parse('AI segmentation response count mismatch', {
        code: 'AI_SEGMENTATION_COUNT_MISMATCH',
        details: {
          expected: originals.length,
          received: Array.isArray(parsed) ? parsed.length : 0,
        },
      }),
    );
  }
  const plan: AiSegmentationPlan = parsed.map((item, index) => {
    const original = normalizeSegmentationText(originals[index]);
    const rawChunks = Array.isArray(item) ? item : [item];
    const chunks = rawChunks
      .map((chunk) => normalizeSegmentationText(String(chunk ?? '')))
      .filter(Boolean);
    if (
      !chunks.length ||
      chunks.length > SEGMENTATION_MAX_CARDS_PER_SENTENCE ||
      chunks.some((chunk) => chunk.length < 2) ||
      compactSegmentationText(chunks.join('')) !== compactSegmentationText(original)
    ) {
      // Invalid/mismatched sentence: let the local smart splitter handle this
      // cue instead of showing broken or overlapping subtitles.
      return null;
    }
    return chunks;
  });
  return ok(plan);
}

export type SegmentationBatch = {
  indices: number[];
  texts: string[];
};

export function segmentationBatches(cues: RawCue[]): SegmentationBatch[] {
  const entries = cues
    .map((cue, index) => ({ index, text: normalizeSegmentationText(cue.text) }))
    .filter((entry) => entry.text);
  return splitByBudget(
    entries,
    SEGMENTATION_MAX_BATCH_SENTENCES,
    SEGMENTATION_MAX_BATCH_CHARS,
  ).map((batch) => ({
    indices: batch.map((entry) => entry.index),
    texts: batch.map((entry) => entry.text),
  }));
}

function shouldSplitSegmentationError(error: AppError): boolean {
  if (error.kind === 'auth' || error.kind === 'cancelled') return false;
  if (
    error.code === 'MISSING_API_KEY' ||
    error.code === 'NO_AI_PROVIDER' ||
    error.code === 'INVALID_BASE_URL'
  ) {
    return false;
  }
  if (isTimeoutError(error)) return true;
  if (error.kind === 'parse') return true;
  const status = errorStatus(error);
  if (typeof status === 'number') {
    return status === 408 || status === 413 || status >= 500;
  }
  // Transport failures without an HTTP status (offline, DNS) are not
  // request-specific: splitting would fan out into a burst of doomed calls.
  return false;
}

async function splitOrFail(
  error: AppError,
  originals: string[],
  completion: AiCompletion,
  provider: AiProviderId,
  contextTitle: string | undefined,
): Promise<Result<AiSegmentationPlan, AppError>> {
  if (originals.length > 1 && shouldSplitSegmentationError(error)) {
    const middle = Math.ceil(originals.length / 2);
    const head = await segmentBatch(
      completion,
      provider,
      originals.slice(0, middle),
      contextTitle,
    );
    if (!head.ok) return head;
    const tail = await segmentBatch(
      completion,
      provider,
      originals.slice(middle),
      contextTitle,
    );
    if (!tail.ok) return tail;
    return ok([...head.value, ...tail.value]);
  }
  if (originals.length <= 1) return ok(originals.map(() => null));
  return err(error);
}

async function segmentBatch(
  completion: AiCompletion,
  provider: AiProviderId,
  originals: string[],
  contextTitle: string | undefined,
): Promise<Result<AiSegmentationPlan, AppError>> {
  const system = contextTitle
    ? `${SEGMENTATION_SYSTEM_PROMPT} Video title for context: ${contextTitle}`
    : SEGMENTATION_SYSTEM_PROMPT;
  const response = await completion.complete({
    system,
    user: JSON.stringify(originals),
    temperature: 0.1,
    providerOrder: [provider],
  });
  if (response.ok) {
    const parsed = parseSegmentationResponse(response.value, originals);
    if (parsed.ok) return parsed;
    return splitOrFail(parsed.error, originals, completion, provider, contextTitle);
  }
  return splitOrFail(response.error, originals, completion, provider, contextTitle);
}

export type SegmentationDeps = EngineDeps & {
  kv: KeyValueStore;
  cache?: TranslationCache;
};

export type AiSegmentationService = {
  createPlan(
    cues: RawCue[],
    contextTitle?: string,
  ): Promise<Result<AiSegmentationPlan | null, AppError>>;
  getPlan(
    videoId: string,
    trackKey: string,
    cues: RawCue[],
    contextTitle?: string,
  ): Promise<Result<AiSegmentationPlan | null, AppError>>;
};

/**
 * AI sentence segmentation. It reuses the translation module's AI batching
 * (`splitByBudget`), error classification (`shouldSplitAiError`), provider
 * selection (`resolveSegmentationProvider`), shared completion helper and
 * timed cache (`createTranslationCache`) instead of copying session scheduling.
 */
export function createAiSegmentationService(deps: SegmentationDeps): AiSegmentationService {
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger;
  const cache =
    deps.cache ?? createTranslationCache({ kv: deps.kv, clock, logger });
  const completion = createAiCompletion(deps);

  const createPlan = async (
    cues: RawCue[],
    contextTitle?: string,
  ): Promise<Result<AiSegmentationPlan | null, AppError>> => {
    if (!cues.length) return ok(null);
    const settings = deps.getSettings();
    const provider = resolveSegmentationProvider(settings);
    if (!provider) return ok(null);
    if (!(await completion.hasProvider([provider]))) return ok(null);
    const plan: AiSegmentationPlan = cues.map(() => null);
    const groups = segmentationBatches(cues);
    for (const group of groups) {
      const segmented = await segmentBatch(completion, provider, group.texts, contextTitle);
      if (!segmented.ok) {
        logger?.warn(
          'AI segmentation batch failed',
          { provider, code: segmented.error.code },
          segmented.error,
        );
        return segmented;
      }
      group.indices.forEach((cueIndex, position) => {
        plan[cueIndex] = segmented.value[position] ?? null;
      });
    }
    return ok(plan.some((chunks) => Array.isArray(chunks)) ? plan : null);
  };

  const getPlan = async (
    videoId: string,
    trackKey: string,
    cues: RawCue[],
    contextTitle?: string,
  ): Promise<Result<AiSegmentationPlan | null, AppError>> => {
    if (!videoId || !trackKey || !cues.length) return ok(null);
    const key = segmentationCacheKey(videoId, trackKey, cues);
    const cached = await cache.loadEntry<AiSegmentationPlan>(key, AI_SEGMENTATION_TTL_MS);
    if (cached && Array.isArray(cached.value) && cached.value.length === cues.length) {
      return ok(cached.value);
    }
    const plan = await createPlan(cues, contextTitle);
    if (!plan.ok) return plan;
    if (plan.value) await cache.save(key, plan.value);
    return plan;
  };

  return { createPlan, getPlan };
}
