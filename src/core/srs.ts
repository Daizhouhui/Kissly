import type { Cue, CueToken, WordEntry } from './types';
import { normalizeWord, vocabularyKey } from './vocabulary';

/**
 * F-02：轻量间隔复习（间隔 1/3/7/15 天）。
 * 参考 Anki 的三档反馈（认识 / 模糊 / 不认识），保持纯函数便于测试。
 */

export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 15] as const;
export type ReviewGrade = 'known' | 'fuzzy' | 'unknown';

export type ReviewResult = {
  mastery: WordEntry['mastery'];
  reviewCount: number;
  dueAt: number;
  lastReviewedAt: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function scheduleReview(
  entry: WordEntry,
  grade: ReviewGrade,
  now = Date.now()
): ReviewResult {
  const nextCount = Math.max(0, (entry.reviewCount ?? 0) + 1);
  if (grade === 'unknown') {
    return {
      mastery: 'new',
      reviewCount: nextCount,
      dueAt: now + REVIEW_INTERVAL_DAYS[0] * DAY_MS,
      lastReviewedAt: now,
    };
  }
  if (grade === 'fuzzy') {
    return {
      mastery: 'learning',
      reviewCount: nextCount,
      dueAt: now + REVIEW_INTERVAL_DAYS[0] * DAY_MS,
      lastReviewedAt: now,
    };
  }
  const index = Math.min(nextCount - 1, REVIEW_INTERVAL_DAYS.length - 1);
  return {
    mastery: 'known',
    reviewCount: nextCount,
    dueAt: now + REVIEW_INTERVAL_DAYS[index] * DAY_MS,
    lastReviewedAt: now,
  };
}

export function isWordDue(entry: WordEntry, now = Date.now()): boolean {
  return entry.dueAt <= now;
}

export function dueWordCount(entries: WordEntry[], now = Date.now()): number {
  return entries.filter((entry) => isWordDue(entry, now)).length;
}

export function vocabularySummary(entries: WordEntry[], now = Date.now()) {
  let due = 0;
  let learning = 0;
  let known = 0;
  let fresh = 0;
  for (const entry of entries) {
    if (isWordDue(entry, now)) due += 1;
    if (entry.mastery === 'known') known += 1;
    else if (entry.mastery === 'learning') learning += 1;
    else fresh += 1;
  }
  return { total: entries.length, due, learning, known, new: fresh };
}

/** 到期优先、再按更新时间倒序，供复习队列使用。 */
export function reviewQueue(entries: WordEntry[], now = Date.now()): WordEntry[] {
  return [...entries]
    .filter((entry) => isWordDue(entry, now))
    .sort(
      (a, b) =>
        a.dueAt - b.dueAt ||
        (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt)
    );
}

export type VocabularyWordToken = {
  text: string;
  index: number;
  start?: number;
  end?: number;
  isWord: boolean;
};

const WORD_PATTERN = /[A-Za-z][A-Za-z'’-]*/g;

export function tokenizeText(
  text: string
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
 * F-01/F-22：把字幕句子拆成可长按/高亮的词元。优先使用自动字幕词级时间，
 * 否则按文本切词且不提供词级时间。
 */
export function cueWordTokens(cue: Pick<Cue, 'text' | 'tokens'>): VocabularyWordToken[] {
  if (Array.isArray(cue.tokens) && cue.tokens.length) {
    const result: VocabularyWordToken[] = [];
    let textOffset = 0;
    const full = cue.text ?? '';
    for (const token of cue.tokens as CueToken[]) {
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
    if (result.length && result.map((item) => item.text).join('').trim() === full.trim()) {
      return result;
    }
  }
  return tokenizeText(cue.text ?? '');
}

/** 当前句是否包含生词本中的单词（横屏字幕层用于决定是否渲染富文本 token）。 */
export function cueHasVocabularyWord(
  cue: Pick<Cue, 'text' | 'tokens'>,
  wordSet: Set<string>
): boolean {
  if (!wordSet || wordSet.size === 0) return false;
  return cueWordTokens(cue).some((token) => {
    if (!token.isWord) return false;
    const normalized = normalizeWord(token.text);
    return Boolean(normalized) && wordSet.has(vocabularyKey(normalized));
  });
}

/**
 * 横屏字幕层是否需要走 token 富文本渲染：
 * 「逐词高亮」和「生词高亮」相互独立，任一命中都要渲染（K3）。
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

/** F-07：返回 token 的 karaoke 状态；无词级时间时整句视为 current。 */
export function tokenKaraokeState(
  tokens: Array<{ start?: number; end?: number }>,
  current: number,
  fallbackWhole = true
): Array<'past' | 'current' | 'future'> {
  const timed = tokens.some(
    (token) => typeof token.start === 'number' && typeof token.end === 'number'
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

/** 判断一个归一化单词是否在生词本中（F-22 高亮用）。 */
export function buildVocabularyWordSet(entries: WordEntry[]): Set<string> {
  return new Set(entries.map((entry) => vocabularyKey(entry.word)));
}