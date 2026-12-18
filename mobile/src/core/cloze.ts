import { tokenizeText } from './srs';

/** F-17：精听挖空听写纯逻辑（按关键词挖空，答案比较忽略大小写与标点）。 */

export type ClozeSegment = {
  text: string;
  blank: boolean;
  answer?: string;
  blankIndex?: number;
};

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'of', 'to', 'in', 'on', 'at',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'it', 'this', 'that', 'i',
  'you', 'he', 'she', 'we', 'they', 'my', 'your', 'his', 'her', 'its', 'our',
  'their', 'so', 'as', 'for', 'with', 'from', 'by', 'have', 'has', 'had', 'do',
  'does', 'did', 'will', 'would', 'can', 'could', 'not', 'no', 'me', 'him',
]);

export function normalizeClozeAnswer(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9']+/g, ' ')
    .trim();
}

export function checkClozeAnswer(input: string, answer: string): boolean {
  return normalizeClozeAnswer(input) === normalizeClozeAnswer(answer);
}

/** 选出值得挖空的实词（长度 >= 4 且非停用词），最多 3 个。 */
export function pickClozeWordIndexes(words: string[]): number[] {
  const candidates: number[] = [];
  words.forEach((word, index) => {
    const clean = word.toLowerCase().replace(/[^a-z']/g, '');
    if (clean.length >= 4 && !STOP_WORDS.has(clean)) candidates.push(index);
  });
  if (candidates.length <= 3) return candidates;
  // 均匀散开分布，避免只挖句首。
  const step = candidates.length / 3;
  return [0, 1, 2].map((slot) => candidates[Math.floor(slot * step)]);
}

export function buildCloze(text: string): {
  segments: ClozeSegment[];
  blanks: string[];
} {
  const tokens = tokenizeText(text);
  const wordIndexes: number[] = [];
  tokens.forEach((token, tokenIndex) => {
    if (token.isWord) wordIndexes.push(tokenIndex);
  });
  const chosenTokenIndexes = new Set(
    pickClozeWordIndexes(wordIndexes.map((index) => tokens[index].text)).map(
      (wordPos) => wordIndexes[wordPos]
    )
  );
  const segments: ClozeSegment[] = [];
  const blanks: string[] = [];
  tokens.forEach((token, tokenIndex) => {
    if (chosenTokenIndexes.has(tokenIndex)) {
      segments.push({
        text: token.text,
        blank: true,
        answer: token.text,
        blankIndex: blanks.length,
      });
      blanks.push(token.text);
    } else {
      const previous = segments[segments.length - 1];
      if (previous && !previous.blank) previous.text += token.text;
      else segments.push({ text: token.text, blank: false });
    }
  });
  return { segments, blanks };
}

/**
 * F-07：逐词高亮：把 token 与已读/当前/未读状态关联。
 * 这个函数放在 cloze 模块仅用于复用？不，tokenKaraokeState 在 srs.ts。
 * 这里保留纯文本答案高亮判断。
 */
export function clozeAnswerStatus(
  input: string | undefined,
  answer: string
): 'empty' | 'correct' | 'wrong' {
  if (!String(input ?? '').trim()) return 'empty';
  return checkClozeAnswer(String(input), answer) ? 'correct' : 'wrong';
}