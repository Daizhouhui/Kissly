import type { CueLike, CueTokenLike, KaraokeState, VocabularyWordToken, WordEntry } from './types';
import { normalizeWord, vocabularyKey } from './vocabulary';

/**
 * Word tokenization and karaoke/highlight state for subtitle cues.
 * Accepts a structural subset of the youtube-data `RawCue` / captions `Cue`
 * types so the learning module depends on youtube-data types only.
 */

const WORD_PATTERN = /[\p{Script=Latin}][\p{Script=Latin}'’-]*/gu;

export function tokenizeText(
  text: string,
): Array<{ text: string; index: number; isWord: boolean }> {
  const result: Array<{ text: string; index: number; isWord: boolean }> = [];
  const source = String(text ?? '');
  let cursor = 0;
  WORD_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = WORD_PATTERN.exec(source))) {
    if (match.index > cursor) {
      result.push({ text: source.slice(cursor, match.index), index: cursor, isWord: false });
    }
    result.push({ text: match[0], index: match.index, isWord: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < source.length) {
    result.push({ text: source.slice(cursor), index: cursor, isWord: false });
  }
  return result;
}

/**
 * Split a cue into long-pressable / highlightable tokens. Prefers auto-caption
 * word timings when they cover the full cue text; otherwise falls back to text
 * tokenization without word timings.
 */
export function cueWordTokens(cue: Pick<CueLike, 'text' | 'tokens'>): VocabularyWordToken[] {
  if (Array.isArray(cue.tokens) && cue.tokens.length) {
    const result: VocabularyWordToken[] = [];
    let textOffset = 0;
    const full = cue.text ?? '';
    for (const token of cue.tokens as CueTokenLike[]) {
      const value = token.text ?? '';
      if (!value) continue;
      result.push({
        text: value,
        index: textOffset,
        start: token.start,
        end: token.end,
        isWord: /[A-Za-z]/.test(value),
      });
      textOffset += value.length;
    }
    if (
      result.length &&
      result
        .map((item) => item.text)
        .join('')
        .trim() === full.trim()
    ) {
      return result;
    }
  }
  return tokenizeText(cue.text ?? '');
}

/** Whether the cue contains a word from the vocabulary list. */
export function cueHasVocabularyWord(
  cue: Pick<CueLike, 'text' | 'tokens'>,
  wordSet: Set<string>,
): boolean {
  if (!wordSet || wordSet.size === 0) return false;
  return cueWordTokens(cue).some((token) => {
    if (!token.isWord) return false;
    const normalized = normalizeWord(token.text);
    return Boolean(normalized) && wordSet.has(vocabularyKey(normalized));
  });
}

/**
 * Whether the landscape subtitle layer needs rich token rendering:
 * karaoke highlight and vocabulary highlight are independent; either hit
 * requires token rendering.
 */
export function shouldRenderRichOverlay(params: {
  karaokeHighlight: boolean;
  hasKaraokeStates: boolean;
  vocabularyHighlight: boolean;
  hasVocabularyHit: boolean;
}): boolean {
  const karaoke = params.karaokeHighlight && params.hasKaraokeStates;
  const vocabulary = params.vocabularyHighlight && params.hasVocabularyHit;
  return karaoke || vocabulary;
}

/** Karaoke state per token; without word timings the whole cue is `current`. */
export function tokenKaraokeState(
  tokens: Array<{ start?: number; end?: number }>,
  current: number,
  fallbackWhole = true,
): KaraokeState[] {
  const timed = tokens.some(
    (token) => typeof token.start === 'number' && typeof token.end === 'number',
  );
  if (!timed) {
    return tokens.map(() => (fallbackWhole ? 'current' : 'future'));
  }
  return tokens.map((token) => {
    if (typeof token.start !== 'number' || typeof token.end !== 'number') {
      return 'future';
    }
    if (current >= token.end) return 'past';
    if (current >= token.start) return 'current';
    return 'future';
  });
}

/** Set of normalized vocabulary keys for highlight lookups. */
export function buildVocabularyWordSet(entries: WordEntry[]): Set<string> {
  return new Set(entries.map((entry) => vocabularyKey(entry.word)));
}
