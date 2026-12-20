/**
 * Pure helpers for the batched Google free endpoint. Kept apart from
 * `google.ts` so they can be unit-tested without React Native's `fetch`/`http`
 * module in scope.
 */

import { tr } from '../i18n';

export const GOOGLE_BATCH_MAX_ITEMS = 12;
/** Keeps one request's text volume close to a single subtitle window. */
export const GOOGLE_BATCH_MAX_CHARS = 1200;

/** The endpoint answered, but not with one item per requested line. */
export class GoogleShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleShapeError';
  }
}

/** Split by item count and text volume so one retry never resends everything. */
export function splitBatches<T extends { text: string }>(
  items: T[],
  maxItems = GOOGLE_BATCH_MAX_ITEMS,
  maxChars = GOOGLE_BATCH_MAX_CHARS
): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let chars = 0;
  for (const item of items) {
    if (
      current.length >= maxItems ||
      (current.length && chars + item.text.length > maxChars)
    ) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(item);
    chars += item.text.length;
  }
  if (current.length) batches.push(current);
  return batches;
}

/**
 * `translate_a/t` answers with plain strings when the source language is
 * explicit, and with `[text, detectedLanguage]` pairs when it is `auto`.
 * Anything else, or the wrong number of items, is a shape error: the caller
 * retries that batch line by line instead of guessing an alignment.
 */
export function parseBatchResponse(text: string, expected: number): string[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new GoogleShapeError(tr('Google 返回格式异常'));
  }
  if (!Array.isArray(data)) throw new GoogleShapeError(tr('Google 返回格式异常'));
  const translated = data.map((item: any) => {
    if (typeof item === 'string') return item;
    if (Array.isArray(item) && typeof item[0] === 'string') return item[0];
    return '';
  });
  if (translated.length !== expected) {
    throw new GoogleShapeError(tr('Google 返回条数不匹配'));
  }
  return translated;
}