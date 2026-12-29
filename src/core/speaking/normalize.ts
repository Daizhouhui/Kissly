/**
 * Text normalization shared by the reference sentence and the transcript.
 *
 * Rules (stage 1, English-focused):
 * - NFKC decomposition + lowercase so casing / full-width / variant glyphs
 *   do not produce false mismatches.
 * - Apostrophes inside contractions are dropped (`don't` -> `dont`) so ASR
 *   output with or without the apostrophe aligns.
 * - Hyphens / dashes split compound words instead of gluing letters together.
 * - All remaining punctuation is dropped; whitespace collapses to single
 *   spaces.
 * - Repeated words are preserved: repetition is a speaking artifact that the
 *   alignment layer must surface as an insertion, not silently collapse here.
 * - Digits are kept as-is; spoken number expansion is out of scope for stage 1.
 */

const APOSTROPHE_PATTERN = /[ʼ’′`']/g;
const DASH_PATTERN = /[–—−-]/g;
const NON_ALNUM_PATTERN = /[^a-z0-9\s]/g;

export function normalizeText(text: string): string {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(APOSTROPHE_PATTERN, '')
    .replace(DASH_PATTERN, ' ')
    .replace(NON_ALNUM_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Split normalized text into tokens; empty input yields an empty array. */
export function normalizeTokens(text: string): string[] {
  const normalized = normalizeText(text);
  return normalized.length === 0 ? [] : normalized.split(' ');
}
