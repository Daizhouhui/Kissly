import type { Cue } from '../../core/captions';
import type { KaraokeState } from '../../core/learning';

export type KaraokeToken = {
  text: string;
  start?: number;
  end?: number;
  isWord: boolean;
};

/** Small visual lead so the spoken word lights up just before its onset. */
export const KARAOKE_LEAD_SEC = 0.075;

const LATIN_WORD = /[A-Za-z][A-Za-z'’-]*/y;
const CJK_CHAR = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;
const WORD_CHAR = /[A-Za-z0-9\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;

function isWordText(text: string): boolean {
  return /[A-Za-z\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/.test(text);
}

/**
 * Splits text into word and separator tokens while preserving the exact text.
 * Latin words stay whole; CJK characters are individual tokens so karaoke can
 * follow character timing on Chinese/Japanese captions.
 */
export function tokenizeKaraoke(text: string): KaraokeToken[] {
  const source = String(text ?? '');
  const tokens: KaraokeToken[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    const rest = source.slice(cursor);
    LATIN_WORD.lastIndex = 0;
    const latin = LATIN_WORD.exec(rest);
    if (latin && latin.index === 0) {
      tokens.push({ text: latin[0], isWord: true });
      cursor += latin[0].length;
      continue;
    }
    const char = source[cursor];
    if (CJK_CHAR.test(char)) {
      tokens.push({ text: char, isWord: true });
      cursor += 1;
      continue;
    }
    let end = cursor + 1;
    while (end < source.length) {
      const next = source[end];
      if (CJK_CHAR.test(next)) break;
      LATIN_WORD.lastIndex = 0;
      const match = LATIN_WORD.exec(source.slice(end));
      if (match && match.index === 0) break;
      end += 1;
    }
    tokens.push({ text: source.slice(cursor, end), isWord: false });
    cursor = end;
  }
  return tokens;
}

/**
 * Proportional word timing estimate used when a caption has no word-level
 * timestamps. Spoken length follows letters/digits (punctuation does not
 * outlast a word) with a +1 floor so short words do not flicker.
 */
export function estimateWordTimings(
  text: string,
  startSec: number,
  endSec: number,
): KaraokeToken[] {
  const tokens = tokenizeKaraoke(text);
  const words = tokens.filter((token) => token.isWord);
  if (
    !words.length ||
    !Number.isFinite(startSec) ||
    !Number.isFinite(endSec) ||
    endSec <= startSec
  ) {
    return tokens;
  }
  const weights = words.map((token) => {
    let count = 0;
    for (const char of token.text) if (WORD_CHAR.test(char)) count += 1;
    return count + 1;
  });
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const duration = endSec - startSec;
  let consumed = 0;
  let cursor = startSec;
  let wordIndex = 0;
  for (const token of tokens) {
    if (!token.isWord) {
      token.start = cursor;
      token.end = cursor;
      continue;
    }
    consumed += weights[wordIndex];
    wordIndex += 1;
    const proportionalEnd =
      wordIndex === words.length ? endSec : startSec + (duration * consumed) / totalWeight;
    const safeEnd = Math.max(cursor, Math.min(endSec, proportionalEnd));
    token.start = cursor;
    token.end = safeEnd;
    cursor = safeEnd;
  }
  return tokens;
}

function hasUsableTokens(cue: Pick<Cue, 'text' | 'tokens' | 'start' | 'end'>): boolean {
  if (!Array.isArray(cue.tokens) || !cue.tokens.length) return false;
  let joined = '';
  for (const token of cue.tokens) {
    if (
      typeof token.start !== 'number' ||
      typeof token.end !== 'number' ||
      !Number.isFinite(token.start) ||
      !Number.isFinite(token.end) ||
      token.end < token.start
    ) {
      return false;
    }
    joined += token.text ?? '';
  }
  if (joined.trim() !== String(cue.text ?? '').trim()) return false;
  return cue.tokens.every(
    (token) => token.start >= cue.start - 0.05 && token.end <= cue.end + 0.05,
  );
}

/**
 * Returns karaoke tokens for a cue: real word timings when they are coherent
 * with the cue text and range, otherwise a proportional estimate over the
 * cue's speech window. This gives every caption word-level highlighting while
 * keeping YouTube's accurate timings whenever they exist.
 */
export function cueKaraokeTokens(
  cue: Pick<Cue, 'text' | 'tokens' | 'start' | 'end'> & { speechEnd?: number },
): KaraokeToken[] {
  if (hasUsableTokens(cue)) {
    return (cue.tokens ?? []).map((token) => ({
      text: token.text ?? '',
      start: token.start,
      end: token.end,
      isWord: isWordText(token.text ?? ''),
    }));
  }
  const end =
    typeof cue.speechEnd === 'number' && cue.speechEnd > cue.start ? cue.speechEnd : cue.end;
  return estimateWordTimings(cue.text ?? '', cue.start, end);
}

export function hasTimedWords(tokens: KaraokeToken[]): boolean {
  return tokens.some(
    (token) => token.isWord && typeof token.start === 'number' && typeof token.end === 'number',
  );
}

/**
 * Index of the word being spoken at `timeSec`. Between words the previously
 * started word stays highlighted so short gaps do not flicker; a small lead
 * makes transitions feel immediate without starting a cue early.
 */
export function activeWordIndex(tokens: KaraokeToken[], timeSec: number): number {
  if (!Number.isFinite(timeSec)) return -1;
  const sync = timeSec + KARAOKE_LEAD_SEC;
  let active = -1;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token.isWord || typeof token.start !== 'number') continue;
    if (token.start <= sync) active = index;
    else break;
  }
  return active;
}

export function karaokeStates(tokens: KaraokeToken[], timeSec: number): KaraokeState[] {
  if (!hasTimedWords(tokens)) return tokens.map(() => 'current');
  const active = activeWordIndex(tokens, timeSec);
  return tokens.map((token, index) => {
    if (!token.isWord) return 'future';
    if (active < 0) return 'future';
    if (index < active) return 'past';
    if (index === active) return 'current';
    return 'future';
  });
}
