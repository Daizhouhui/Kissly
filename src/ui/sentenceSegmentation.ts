import type { Cue, CueToken, CueTimingPrecision } from '../core/types';
import { setLru, touchLru } from '../core/lruMap';

type WinkRuntime = {
  client: {
    readDoc(text: string): {
      sentences(): { out(): string[] };
      tokens(): { each(callback: (token: any) => void): void };
    };
    its: { value: any; pos: any };
  };
  its: { value: any; pos: any };
};

let winkRuntime: WinkRuntime | null = null;

function unwrapModuleDefault(moduleValue: any): any {
  return moduleValue && moduleValue.default ? moduleValue.default : moduleValue;
}

// O-3: winkNLP + 英文模型体量较大，改为首次真正分析英文句子时才同步加载并
// 缓存；路由预加载本模块时不再付出模型初始化成本（CJK/纯标点路径永不触发）。
function getWinkRuntime(): WinkRuntime {
  if (winkRuntime) return winkRuntime;
  const nlpModule = require('wink-nlp');
  const modelModule = require('wink-eng-lite-web-model');
  const createWinkNLP = unwrapModuleDefault(nlpModule);
  const model = unwrapModuleDefault(modelModule);
  const client = createWinkNLP(model);
  winkRuntime = { client, its: client.its };
  return winkRuntime;
}

const ANALYSIS_CACHE_LIMIT = 512;
const analysisCache = new Map<string, TextAnalysis | null>();

type AnalyzedToken = {
  text: string;
  pos: string;
  start: number;
  end: number;
};

type TextAnalysis = {
  sentences: string[];
  tokens: AnalyzedToken[];
};

function analyzeEnglishText(text: string): TextAnalysis | null {
  if (!text) return null;
  // The bundled wink model is English. CJK and other scripts keep the
  // existing punctuation rules so this does not downgrade those languages.
  if (/[\u3000-\u9fff\u3040-\u30ff\uac00-\ud7af]/u.test(text)) return null;
  if (analysisCache.has(text)) {
    const cached = analysisCache.get(text) ?? null;
    touchLru(analysisCache, text);
    return cached;
  }

  let result: TextAnalysis | null = null;
  try {
    const wink = getWinkRuntime();
    const winkIts = wink.its;
    const doc = wink.client.readDoc(text);
    const sentences = doc.sentences()
      .out()
      .map((sentence: string) => normalizeText(sentence))
      .filter(Boolean);
    const compactInput = text.replace(/\s+/gu, '');
    const compactOutput = sentences.join('').replace(/\s+/gu, '');
    if (sentences.length && compactOutput === compactInput) {
      const tokens: AnalyzedToken[] = [];
      let cursor = 0;
      doc.tokens().each((token: any) => {
        const value = String(token.out(winkIts.value) ?? '');
        if (!value) return;
        let start = text.indexOf(value, cursor);
        if (start < 0) start = text.indexOf(value);
        if (start < 0) throw new Error('token not found');
        tokens.push({
          text: value,
          pos: String(token.out(winkIts.pos) ?? ''),
          start,
          end: start + value.length,
        });
        cursor = start + value.length;
      });
      result = { sentences, tokens };
    }
  } catch {
    result = null;
  }

  // O-7: 满员时按 LRU 淘汰最久未使用的句子，而不是整表清空导致重新分词。
  setLru(analysisCache, text, result, ANALYSIS_CACHE_LIMIT);
  return result;
}

function significantTokenAfter(
  tokens: AnalyzedToken[],
  startIndex: number
): { token: AnalyzedToken; index: number } | null {
  for (let index = startIndex; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.pos === 'PUNCT' || token.pos === 'SYM' || token.pos === 'SPACE') {
      if (token.text === ',' || token.text === ';') return null;
      continue;
    }
    return { token, index };
  }
  return null;
}

function hasClauseVerbWithin(
  tokens: AnalyzedToken[],
  startIndex: number,
  maxSignificantTokens = 5
): boolean {
  let seen = 0;
  for (let index = startIndex; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.pos === 'PUNCT' || token.pos === 'SYM' || token.pos === 'SPACE') {
      if (/^[,;.!?]$/u.test(token.text)) return false;
      continue;
    }
    seen += 1;
    if (token.pos === 'VERB' || token.pos === 'AUX') return true;
    if (seen >= maxSignificantTokens) return false;
  }
  return false;
}

/**
 * Use winkNLP's tokenizer + POS tagger to decide whether a comma separates
 * clauses. A comma before an adjective ("natural, easy to understand") or
 * inside a list is not a clause boundary; a comma before a new subject that
 * has a verb, relative/subordinate clause, or coordinated clause is.
 */
function winkClauseCommaIndexes(text: string): Set<number> | null {
  const analysis = analyzeEnglishText(text);
  if (!analysis?.tokens.length) return null;
  const tokens = analysis.tokens;
  const boundaries = new Set<number>();

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.text === ';') {
      boundaries.add(token.start);
      continue;
    }
    if (token.text !== ',') continue;

    const next = significantTokenAfter(tokens, index + 1);
    if (!next) continue;
    const nextPos = next.token.pos;
    const nextWord = next.token.text.toLowerCase();
    const isConjunction =
      nextPos === 'CCONJ' ||
      nextPos === 'SCONJ' ||
      // wink often tags sentence-linking "so / yet / then" as adverbs; when a
      // finite verb follows they still start a new clause.
      (nextPos === 'ADV' &&
        /^(?:so|yet|then|however|therefore|meanwhile|otherwise|instead|still)$/u.test(
          nextWord
        ));
    const canStartClause =
      isConjunction ||
      nextPos === 'DET' ||
      nextPos === 'PRON' ||
      nextPos === 'PROPN' ||
      nextPos === 'NOUN' ||
      nextPos === 'NUM' ||
      nextPos === 'VERB' ||
      nextPos === 'AUX';
    if (!canStartClause) continue;

    // Require a finite verb/auxiliary soon after the comma. This keeps noun
    // lists ("apples, bananas, oranges, and pears") and bare adverbial
    // fragments ("...months, every single day") together.
    const scanFrom = isConjunction ? next.index + 1 : next.index;
    if (hasClauseVerbWithin(tokens, scanFrom, 5)) {
      boundaries.add(token.start);
    }
  }

  return boundaries;
}

type Segment = {
  start: number;
  end: number;
  text: string;
  translation?: string;
  tokens?: CueToken[];
  timingPrecision?: CueTimingPrecision;
  sourceStart?: number;
  sourceEnd?: number;
  speechStart?: number;
  speechEnd?: number;
};

type TextRange = {
  text: string;
  start: number;
  end: number;
};

type TokenSpan = {
  start: number;
  end: number;
  timeStart: number;
  timeEnd: number;
};

const SENTENCE_END = /[.!?。！？…]["'”’)\]]*\s*$/u;
const TITLE_ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'mt']);
const NON_TERMINAL_ABBREVIATIONS = new Set([
  'etc',
  'eg',
  'ie',
  'vs',
  'am',
  'pm',
  'us',
  'uk',
  'no',
]);

const SMART_TARGET_CHARS = 92;
const SMART_MIN_CHARS = 20;
const SMART_MAX_CHARS = 112;
const SMART_MAX_WORDS = 20;
const SMART_MAX_DURATION = 9;
const WHOLE_MAX_CHARS = 320;
const WHOLE_MAX_DURATION = 24;
const EMERGENCY_MAX_CHARS = 420;
const EMERGENCY_MAX_DURATION = 36;

function normalizeText(value: string): string {
  return String(value ?? '')
    .replace(/\s+/gu, ' ')
    .replace(/\s+([,.!?;:，。！？；：])/gu, '$1')
    .trim();
}

function trimRange(text: string, start: number, end: number): TextRange {
  let left = Math.max(0, Math.min(text.length, start));
  let right = Math.max(left, Math.min(text.length, end));
  while (left < right && /\s/u.test(text[left])) left += 1;
  while (right > left && /\s/u.test(text[right - 1])) right -= 1;
  return { text: text.slice(left, right), start: left, end: right };
}

function locatePieces(text: string, pieces: string[]): TextRange[] | null {
  const ranges: TextRange[] = [];
  let cursor = 0;
  for (const piece of pieces) {
    if (!piece) continue;
    let start = text.indexOf(piece, cursor);
    if (start < 0) start = text.indexOf(piece);
    if (start < 0) return null;
    const end = start + piece.length;
    ranges.push({ text: piece, start, end });
    cursor = end;
  }
  return ranges.length ? ranges : null;
}

/**
 * Map timed caption tokens back onto the normalized cue text. Whitespace is
 * ignored while matching so English words and CJK phrases share one path.
 */
function buildTokenSpans(
  text: string,
  tokens: CueToken[] | undefined
): TokenSpan[] {
  if (!tokens?.length) return [];
  const positions: number[] = [];
  let compact = '';
  for (let index = 0; index < text.length; index += 1) {
    if (/\s/u.test(text[index])) continue;
    compact += text[index];
    positions.push(index);
  }
  if (!compact) return [];

  const spans: TokenSpan[] = [];
  let cursor = 0;
  for (const token of tokens) {
    const needle = String(token.text ?? '').replace(/\s+/gu, '');
    if (!needle) continue;
    const found = compact.indexOf(needle, cursor);
    if (found < 0) return [];
    const start = positions[found];
    const end = positions[found + needle.length - 1] + 1;
    if (
      end > start &&
      Number.isFinite(token.start) &&
      Number.isFinite(token.end) &&
      token.end > token.start
    ) {
      spans.push({
        start,
        end,
        timeStart: token.start,
        timeEnd: token.end,
      });
    }
    cursor = found + needle.length;
  }
  return spans;
}

function tokensForRange(
  spans: TokenSpan[],
  text: string,
  range: TextRange
): CueToken[] | undefined {
  if (!spans.length) return undefined;
  const tokens: CueToken[] = [];
  for (const span of spans) {
    const overlapStart = Math.max(range.start, span.start);
    const overlapEnd = Math.min(range.end, span.end);
    if (overlapStart >= overlapEnd) continue;
    const spanLength = Math.max(1, span.end - span.start);
    const spanDuration = span.timeEnd - span.timeStart;
    const start =
      overlapStart === span.start
        ? span.timeStart
        : span.timeStart +
          (spanDuration * (overlapStart - span.start)) / spanLength;
    const end =
      overlapEnd === span.end
        ? span.timeEnd
        : span.timeStart +
          (spanDuration * (overlapEnd - span.start)) / spanLength;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      continue;
    }
    const piece = trimRange(text, overlapStart, overlapEnd).text;
    if (!piece) continue;
    tokens.push({
      text: piece,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
    });
  }
  return tokens.length ? tokens : undefined;
}

function speechTimingForRange(
  spans: TokenSpan[],
  range: TextRange
): { start: number; end: number } | null {
  if (!spans.length) return null;
  let start: number | null = null;
  let end: number | null = null;
  for (const span of spans) {
    const overlapStart = Math.max(range.start, span.start);
    const overlapEnd = Math.min(range.end, span.end);
    if (overlapStart >= overlapEnd) continue;
    const spanLength = Math.max(1, span.end - span.start);
    const spanDuration = span.timeEnd - span.timeStart;
    const overlapTimeStart =
      overlapStart === span.start
        ? span.timeStart
        : span.timeStart +
          (spanDuration * (overlapStart - span.start)) / spanLength;
    const overlapTimeEnd =
      overlapEnd === span.end
        ? span.timeEnd
        : span.timeStart +
          (spanDuration * (overlapEnd - span.start)) / spanLength;
    if (start === null) start = overlapTimeStart;
    end = overlapTimeEnd;
  }
  if (start === null || end === null || end <= start) return null;
  return { start, end };
}

function needsSpace(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (/[\u3000-\u9fff]$/u.test(left) || /^[\u3000-\u9fff]/u.test(right)) {
    return false;
  }
  return !/[\s([{"'“]$/u.test(left) && !/^[.,!?;:，。！？；：)\]}”’]/u.test(right);
}

function joinText(left: string, right: string): string {
  const a = normalizeText(left);
  const b = normalizeText(right);
  if (!a) return b;
  if (!b) return a;
  return `${a}${needsSpace(a, b) ? ' ' : ''}${b}`;
}

function isSentenceEnd(text: string, nextText?: string): boolean {
  const value = normalizeText(text);
  if (!SENTENCE_END.test(value)) return false;
  if (!value.endsWith('.')) return true;

  const periodIndex = value.length - 1;
  const rawWord =
    value.slice(0, periodIndex).match(/['’A-Za-z.]+$/u)?.[0] ?? '';
  const word = rawWord.replace(/\./gu, '').toLowerCase();
  const next = normalizeText(nextText ?? '');
  const nextStartsLower = /^[a-z]/u.test(next);

  // Titles and initials never end a sentence on their own, even before a name:
  // "Hi Mr." + "Hinkel." must become "Hi Mr. Hinkel.".
  if (TITLE_ABBREVIATIONS.has(word)) return false;
  if (!rawWord.includes('.') && /^[a-z]$/u.test(word)) return false;

  // "U.S. government" continues; "U.S. It is..." ends a sentence.
  if (rawWord.includes('.')) return !nextStartsLower;

  // "etc." / "No." / "3 pm." can end a sentence when the next cue starts a
  // new one, but stay attached when the next word is lowercase ("No. 5").
  if (NON_TERMINAL_ABBREVIATIONS.has(word)) return !nextStartsLower;

  return true;
}

function isAbbreviationPeriod(text: string, periodIndex: number): boolean {
  const previous = text[periodIndex - 1] ?? '';
  const next = text[periodIndex + 1] ?? '';
  const nextNonSpace = text.slice(periodIndex + 1).match(/\S/u)?.[0] ?? '';
  if (/\d/u.test(previous) && /\d/u.test(next)) return true;
  if (previous && next && /[A-Za-z]/u.test(previous) && /[A-Za-z]/u.test(next)) {
    return true;
  }
  const rawWord =
    text.slice(0, periodIndex).match(/['’A-Za-z.]+$/u)?.[0] ?? '';
  if (rawWord.includes('.') && (!nextNonSpace || /[A-Z]/u.test(nextNonSpace))) {
    // "U.S. It is..." ends a sentence; "U.S. government" is an abbreviation.
    return false;
  }
  const word = rawWord.replace(/\./gu, '').toLowerCase();
  if (!word) return false;
  if (TITLE_ABBREVIATIONS.has(word) || NON_TERMINAL_ABBREVIATIONS.has(word)) {
    return true;
  }
  // A single-letter initial before a name ("J. Smith") is not a sentence end.
  if (/^[a-z]$/u.test(word)) {
    if (!nextNonSpace || /[A-Z]/u.test(nextNonSpace)) return true;
  }
  return false;
}

/**
 * Split a caption chunk at sentence punctuation. YouTube's manual tracks often
 * put two display lines into one cue, and those lines may contain a sentence
 * boundary plus the beginning of the next sentence. Splitting only at cue
 * boundaries cannot recover that structure.
 */
function splitTextIntoSentencesRules(value: string): string[] {
  const text = normalizeText(value);
  if (!text) return [];
  const pieces: string[] = [];
  let start = 0;
  let index = 0;

  while (index < text.length) {
    const char = text[index];
    const isSentencePunctuation = /[.!?。！？…]/u.test(char);
    if (!isSentencePunctuation) {
      index += 1;
      continue;
    }

    let end = index + 1;
    if (char === '.' && text[index + 1] === '.') {
      while (text[end] === '.') end += 1;
    }
    while (/["'”’)\]]/u.test(text[end] ?? '')) end += 1;

    const next = text[end] ?? '';
    const hasBoundarySpace = !next || /\s/u.test(next);
    const startsNewSentence = /[A-Z\u4e00-\u9fff]/u.test(next);
    const isPeriod = char === '.';
    if (
      isPeriod &&
      (isAbbreviationPeriod(text, index) ||
        (!hasBoundarySpace && !/["'”’)\]]/u.test(next) && !startsNewSentence))
    ) {
      index = end;
      continue;
    }

    const piece = text.slice(start, end).trim();
    if (piece) pieces.push(piece);
    start = end;
    index = end;
  }

  const tail = text.slice(start).trim();
  if (tail) pieces.push(tail);
  return pieces.length ? pieces : [text];
}

export function splitTextIntoSentences(value: string): string[] {
  const text = normalizeText(value);
  if (!text) return [];
  const analysis = analyzeEnglishText(text);
  if (analysis?.sentences.length) {
    // wink gives the primary sentence boundaries; the punctuation pass catches
    // rare misses around contractions ("...come in. Working...") without
    // breaking abbreviations it already kept together.
    const refined = analysis.sentences.flatMap((sentence) =>
      splitTextIntoSentencesRules(sentence)
    );
    if (refined.length) return refined.map(normalizeText).filter(Boolean);
    return analysis.sentences.map(normalizeText).filter(Boolean);
  }
  return splitTextIntoSentencesRules(text);
}

function translationBoundaryPenalty(value: string, position: number): number | null {
  const left = value[position - 1] ?? '';
  const right = value[position] ?? '';
  if (!left || !right) return null;
  if (/[，,；;：:、。！？.!?]/u.test(left)) {
    if (
      (left === ',' || left === '，') &&
      /\d/u.test(value[position - 2] ?? '') &&
      /\d/u.test(right)
    ) {
      return null;
    }
    return 0;
  }
  if (/\s/u.test(left) || /\s/u.test(right)) return 2;
  if (
    /^(?:并且|而且|但是|可是|不过|所以|因此|于是|然后|同时|随后|以及|或者|还是|而|但|且|并)/u.test(
      value.slice(position)
    )
  ) {
    return 2;
  }
  // Never cut in the middle of an English word or a number.
  if (/[A-Za-z0-9]/u.test(left) && /[A-Za-z0-9]/u.test(right)) return null;
  // Starting a Chinese chunk with a structural particle ("的/了/着") is
  // almost always a broken phrase, so avoid it unless nothing else fits.
  if (/^[的地得了着过们]/u.test(value.slice(position))) return 30;
  // Chinese has no spaces; cutting inside a Chinese run is allowed only when
  // no punctuation/connector/script boundary is close enough. The high
  // penalty keeps nearby clause connectors (e.g. "并"/"而") as preferred.
  const leftCjk = /[\u3000-\u9fff]/u.test(left);
  const rightCjk = /[\u3000-\u9fff]/u.test(right);
  if (leftCjk && rightCjk) return 16;
  if (leftCjk || rightCjk) return 4;
  return 12;
}

/**
 * One translated chunk can cover several source sentences when the provider
 * joins clauses with a Chinese comma. Assigning the whole chunk to the
 * longest source fragment leaves the other cards with no translation. Cut the
 * chunk at a punctuation/word boundary near each source fragment's weighted
 * position instead.
 */
function splitSingleTranslation(
  translation: string,
  sourcePieces: string[]
): string[] | null {
  const value = normalizeText(translation);
  const count = sourcePieces.length;
  if (!value || count <= 1) return [value];
  if (value.length < count) return null;

  const weights = sourcePieces.map((piece) => Math.max(1, piece.length));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const minimum = Math.max(1, Math.floor(value.length / (count * 3)));
  const cuts: number[] = [];
  let consumed = 0;

  for (let index = 0; index < count - 1; index += 1) {
    consumed += weights[index];
    const ideal = Math.round((value.length * consumed) / totalWeight);
    const lower = Math.max(
      (cuts[cuts.length - 1] ?? 0) + minimum,
      1
    );
    const upper = Math.min(
      value.length - minimum * (count - index - 1),
      value.length - 1
    );
    if (lower > upper) return null;

    const radius = Math.max(6, Math.round((value.length / count) * 0.7));
    let best = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    let bestPenalty = Number.POSITIVE_INFINITY;
    const consider = (from: number, to: number) => {
      for (let position = from; position <= to; position += 1) {
        const penalty = translationBoundaryPenalty(value, position);
        if (penalty === null) continue;
        const score = Math.abs(position - ideal) + penalty;
        if (
          score < bestScore ||
          (score === bestScore && penalty < bestPenalty)
        ) {
          best = position;
          bestScore = score;
          bestPenalty = penalty;
        }
      }
    };

    consider(
      Math.max(lower, ideal - radius),
      Math.min(upper, ideal + radius)
    );
    if (best < 0) consider(lower, upper);
    if (best < 0) return null;
    if (best <= (cuts[cuts.length - 1] ?? 0)) return null;
    cuts.push(best);
  }

  const pieces: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    const piece = value.slice(start, cut).trim();
    if (!piece) return null;
    pieces.push(piece);
    start = cut;
  }
  const tail = value.slice(start).trim();
  if (!tail) return null;
  pieces.push(tail);
  return pieces.length === count ? pieces : null;
}

function stripRepeatedTranslationLead(
  translation: string | undefined,
  previousTranslation: string | undefined
): string | undefined {
  if (!translation || !previousTranslation) return translation;
  const match = translation.match(/^([^：:，,。！？!?\s]{1,8})[：:]/u);
  if (!match) return translation;
  const prefix = match[1];
  const previous = normalizeText(previousTranslation).replace(
    /[。！？!?，,；;：:]+$/u,
    ''
  );
  if (!previous.endsWith(prefix)) return translation;
  const rest = translation.slice(match[0].length).trim();
  return rest || translation;
}

function alignTranslationByPosition(translation: string, sourcePieces: string[]): string[] {
  const translated = splitTextIntoSentences(translation);
  if (!translated.length) return sourcePieces.map(() => '');
  if (translated.length === 1) {
    const split = splitSingleTranslation(translated[0], sourcePieces);
    if (split) return split;
  }

  const output = sourcePieces.map(() => '');
  const sourceWeights = sourcePieces.map((piece) => Math.max(1, piece.length));
  const sourceTotal = sourceWeights.reduce((sum, weight) => sum + weight, 0);
  const translatedWeights = translated.map((piece) => Math.max(1, piece.length));
  const translatedTotal = translatedWeights.reduce((sum, weight) => sum + weight, 0);
  const sourceCenters: number[] = [];
  const translatedCenters: number[] = [];
  let cursor = 0;

  for (const weight of sourceWeights) {
    sourceCenters.push((cursor + weight / 2) / sourceTotal);
    cursor += weight;
  }
  cursor = 0;
  for (const weight of translatedWeights) {
    translatedCenters.push((cursor + weight / 2) / translatedTotal);
    cursor += weight;
  }

  const groups = sourcePieces.map(() => [] as string[]);
  translated.forEach((piece, index) => {
    let nearest = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    sourceCenters.forEach((center, sourceIndex) => {
      const distance = Math.abs(center - translatedCenters[index]);
      if (distance < nearestDistance) {
        nearest = sourceIndex;
        nearestDistance = distance;
      }
    });
    groups[nearest].push(piece);
  });

  return groups.map((group) => joinText('', group.join(' ')));
}

function splitTranslationByChunks(
  translation: string | undefined,
  sourceChunks: string[]
): string[] {
  if (!translation) return sourceChunks.map(() => '');
  if (sourceChunks.length <= 1) return [translation];
  const direct = splitTextIntoSentences(translation);
  if (direct.length === sourceChunks.length) return direct;

  const value = normalizeText(translation);
  const weights = sourceChunks.map((chunk) => Math.max(1, chunk.length));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const cuts: number[] = [];
  let cumulative = 0;

  for (let index = 0; index < weights.length - 1; index += 1) {
    cumulative += weights[index];
    const expected = Math.round((value.length * cumulative) / totalWeight);
    const previousCut = cuts[cuts.length - 1] ?? 0;
    const lower = Math.max(1, previousCut + 1, expected - 18);
    const upper = Math.min(
      value.length - 1,
      value.length - (weights.length - index - 1),
      expected + 18
    );
    let cut = expected;
    let bestScore = Number.POSITIVE_INFINITY;
    let bestPenalty = Number.POSITIVE_INFINITY;
    for (let position = lower; position <= upper; position += 1) {
      const penalty = translationBoundaryPenalty(value, position);
      if (penalty === null) continue;
      const score = Math.abs(position - expected) + penalty;
      if (
        score < bestScore ||
        (score === bestScore && penalty < bestPenalty)
      ) {
        cut = position;
        bestScore = score;
        bestPenalty = penalty;
      }
    }
    cuts.push(cut);
  }

  const pieces: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    if (cut <= start || cut >= value.length) continue;
    const piece = value.slice(start, cut).trim();
    if (piece) pieces.push(piece);
    start = cut;
  }
  const tail = value.slice(start).trim();
  if (tail) pieces.push(tail);

  const isMeaningfulPiece = (piece: string) => /[\p{L}\p{N}]/u.test(piece);
  if (
    pieces.length === sourceChunks.length &&
    pieces.every(isMeaningfulPiece)
  ) {
    return pieces;
  }
  if (
    pieces.length === sourceChunks.length &&
    pieces.some((piece) => !isMeaningfulPiece(piece))
  ) {
    // Never show a card whose translation is only "。" or a stray comma.
    return alignTranslationByPosition(translation, sourceChunks);
  }
  return alignTranslationByPosition(translation, sourceChunks);
}

function translationPieces(translation: string | undefined, sourcePieces: string[]): string[] {
  if (!translation) return sourcePieces.map(() => '');
  if (sourcePieces.length <= 1) return [translation];
  const direct = splitTextIntoSentences(translation);
  if (direct.length === sourcePieces.length) return direct;
  return alignTranslationByPosition(translation, sourcePieces);
}

function buildTimedSegments(
  unit: Segment,
  ranges: TextRange[],
  translations: string[]
): Segment[] {
  const text = normalizeText(unit.text);
  const wordTrack = unit.timingPrecision === 'word';
  const tokenSpans = wordTrack
    ? buildTokenSpans(text, unit.tokens)
    : [];
  const hasTokenTiming = tokenSpans.length > 0;
  const weights = ranges.map((range) => Math.max(1, range.text.length));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const duration = Math.max(0.01, unit.end - unit.start);
  const output: Segment[] = [];
  let consumed = 0;

  ranges.forEach((range, index) => {
    consumed += weights[index];
    const proportionalEnd =
      index === ranges.length - 1
        ? unit.end
        : unit.start + (duration * consumed) / totalWeight;
    const tokenTime = hasTokenTiming
      ? speechTimingForRange(tokenSpans, range)
      : null;
    let start =
      tokenTime?.start ??
      (output.length ? output[output.length - 1].end : unit.start);
    let end = tokenTime?.end ?? proportionalEnd;

    if (!Number.isFinite(start)) start = unit.start;
    if (!Number.isFinite(end)) end = start + 0.01;
    start = Math.max(unit.start, start);
    if (output.length) {
      start = Math.max(start, output[output.length - 1].end);
    }
    if (end <= start) end = start + 0.01;
    end = Math.min(end, Math.max(unit.end, start + 0.01));

    const tokens = hasTokenTiming
      ? tokensForRange(tokenSpans, text, range)
      : undefined;
    const speechStart = tokenTime ? tokenTime.start : start;
    const speechEnd = tokenTime ? tokenTime.end : end;

    output.push({
      start,
      end,
      text: range.text,
      ...(translations[index]?.trim()
        ? { translation: translations[index].trim() }
        : {}),
      ...(tokens ? { tokens } : {}),
      timingPrecision: wordTrack ? 'word' : 'cue',
      sourceStart: unit.sourceStart ?? unit.start,
      sourceEnd: unit.sourceEnd ?? unit.end,
      speechStart,
      speechEnd,
    });
  });
  return output;
}

function splitCue(cue: Cue): Segment[] {
  const text = normalizeText(cue.text);
  const pieces = splitTextIntoSentences(cue.text);
  if (!text || !pieces.length) return [];
  const translations = translationPieces(cue.translation, pieces);
  const unit: Segment = {
    start: cue.start,
    end: cue.end,
    text,
    translation: cue.translation,
    tokens: cue.tokens,
    timingPrecision:
      cue.timingPrecision === 'word' && cue.tokens?.length ? 'word' : 'cue',
    sourceStart: cue.start,
    sourceEnd: cue.end,
  };
  const ranges = locatePieces(text, pieces);
  if (ranges) return buildTimedSegments(unit, ranges, translations);

  // Defensive fallback: keep the display split even if normalization changed
  // the text enough that pieces can no longer be located verbatim.
  const weights = pieces.map((piece) => Math.max(1, piece.length));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const duration = Math.max(0.01, cue.end - cue.start);
  const segments: Segment[] = [];
  let consumed = 0;

  pieces.forEach((piece, index) => {
    consumed += weights[index];
    const start = segments.length
      ? segments[segments.length - 1].end
      : cue.start;
    const end =
      index === pieces.length - 1
        ? cue.end
        : cue.start + (duration * consumed) / totalWeight;
    const safeStart = Math.max(cue.start, start);
    const safeEnd = Math.min(
      cue.end,
      Math.max(safeStart + 0.01, Math.max(start + 0.01, end))
    );
    const wordTrack = unit.timingPrecision === 'word';
    segments.push({
      start: safeStart,
      end: safeEnd,
      text: piece,
      ...(translations[index]?.trim()
        ? { translation: translations[index].trim() }
        : {}),
      timingPrecision: wordTrack ? 'word' : 'cue',
      sourceStart: cue.start,
      sourceEnd: cue.end,
      speechStart: safeStart,
      speechEnd: safeEnd,
    });
  });

  return segments;
}

function mergeSegments(left: Segment, right: Segment): Segment {
  const bothWord =
    left.timingPrecision === 'word' &&
    right.timingPrecision === 'word' &&
    !!left.tokens?.length &&
    !!right.tokens?.length;
  const tokens = bothWord
    ? [...left.tokens!, ...right.tokens!]
    : undefined;
  const sourceStart = left.sourceStart ?? left.start;
  const sourceEnd = right.sourceEnd ?? right.end;
  const speechStart = tokens?.length
    ? tokens[0].start
    : sourceStart;
  const speechEnd = tokens?.length
    ? tokens[tokens.length - 1].end
    : sourceEnd;
  return {
    start: left.start,
    end: right.end,
    text: joinText(left.text, right.text),
    translation:
      left.translation || right.translation
        ? joinText(left.translation ?? '', right.translation ?? '')
        : undefined,
    ...(tokens ? { tokens } : {}),
    timingPrecision: bothWord ? 'word' : 'cue',
    sourceStart,
    sourceEnd,
    speechStart,
    speechEnd,
  };
}

function shouldEmergencyFlush(segment: Segment): boolean {
  const duration = segment.end - segment.start;
  return (
    segment.text.length >= EMERGENCY_MAX_CHARS ||
    duration >= EMERGENCY_MAX_DURATION
  );
}

function groupSentences(segments: Segment[]): Segment[] {
  const units: Segment[] = [];
  let current: Segment | null = null;

  for (const segment of segments) {
    if (!current) {
      current = { ...segment };
    } else if (isSentenceEnd(current.text, segment.text)) {
      units.push(current);
      current = { ...segment };
    } else {
      current = mergeSegments(current, segment);
    }

    if (current && shouldEmergencyFlush(current)) {
      units.push(current);
      current = null;
    }
  }
  if (current) units.push(current);
  return units;
}

type BoundaryCandidate = {
  index: number;
  penalty: number;
};

// A cut is scored by distance to the balanced position first. These small
// language penalties only break ties so a balanced cut does not leave a bare
// "and" / "for" / "so much" dangling at the edge of a card.
const DANGLING_END_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'so', 'because', 'although', 'though',
  'while', 'if', 'when', 'that', 'which', 'who', 'whom', 'whose', 'to', 'of',
  'in', 'on', 'at', 'for', 'with', 'from', 'by', 'as', 'than', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does',
  'did', 'can', 'could', 'will', 'would', 'should', 'may', 'might', 'must',
  'not', 'very', 'really', 'more', 'most', 'much', 'many', 'just', 'only',
  'also', 'then', 'there', 'here', 'his', 'her', 'my', 'your', 'our',
  'their', 'its', 'this', 'these', 'those',
]);
const CONNECTOR_START_WORDS = new Set([
  'and', 'or', 'but', 'so', 'because', 'although', 'though', 'while', 'if',
  'when', 'than',
]);

function contextualBoundaryPenalty(value: string, index: number): number {
  const left = value.slice(0, index).trimEnd();
  const right = value.slice(index).trimStart();
  if (/[,;:，；：—–]$/u.test(left)) return 0;
  const lastWord = (left.match(/([A-Za-z']+)$/u)?.[1] ?? '').toLowerCase();
  const firstWord = (right.match(/^([A-Za-z']+)/u)?.[1] ?? '').toLowerCase();
  let penalty = 0;
  if (DANGLING_END_WORDS.has(lastWord)) penalty += 50;
  // Short modifiers/verbs ("air conditioners", "set to") bind tightly to
  // what follows; prefer an adjacent cut that keeps the phrase whole.
  else if (lastWord.length > 1 && lastWord.length <= 4) penalty += 10;
  if (CONNECTOR_START_WORDS.has(firstWord)) penalty += 30;
  // Starting a card with a determiner usually leaves the previous card
  // dangling mid-phrase (e.g. "isolate / the mystery chemical").
  if (
    /^(?:a|an|the|this|that|these|those|my|your|his|her|its|our|their)$/u.test(
      firstWord
    )
  ) {
    penalty += 20;
  }
  return penalty;
}

/**
 * Candidate cut points with a small preference for real punctuation/clause
 * boundaries over ordinary word gaps. The final cut is chosen by distance to
 * the balanced ideal position, so the same sentence is cut differently when
 * its total length changes.
 */
const BAD_BOUNDARY_LEFT_POS = new Set([
  'DET', 'CCONJ', 'SCONJ', 'ADP', 'PART', 'AUX', 'VERB', 'NUM',
]);
const BAD_BOUNDARY_RIGHT_POS = new Set([
  'DET', 'CCONJ', 'SCONJ', 'PART', 'NUM',
]);

function winkWordBoundaryPenalty(text: string, index: number): number | null {
  const analysis = analyzeEnglishText(text);
  if (!analysis?.tokens.length) return null;
  const leftRaw = text.slice(0, index).trimEnd();
  if (/[,;:，；：—–]$/u.test(leftRaw)) return 0;

  let left: AnalyzedToken | undefined;
  let right: AnalyzedToken | undefined;
  for (const token of analysis.tokens) {
    if (token.pos === 'PUNCT' || token.pos === 'SYM' || token.pos === 'SPACE') {
      continue;
    }
    if (token.end <= index) {
      left = token;
    } else if (token.start >= index) {
      right = token;
      break;
    }
  }
  if (!left || !right) return null;

  let penalty = 0;
  if (BAD_BOUNDARY_LEFT_POS.has(left.pos)) {
    penalty += 18;
    if (left.pos !== 'VERB' && left.pos !== 'AUX' && left.pos !== 'NUM') {
      penalty += 12;
    }
  }
  if (
    (left.pos === 'NOUN' || left.pos === 'PROPN') &&
    (right.pos === 'NOUN' || right.pos === 'PROPN')
  ) {
    penalty += 25;
  }
  if (left.pos === 'PROPN' && right.pos === 'VERB') penalty += 8;
  if (BAD_BOUNDARY_RIGHT_POS.has(right.pos)) penalty += 10;
  return penalty;
}

function smartBoundaryCandidates(text: string): BoundaryCandidate[] {
  const value = normalizeText(text);
  const candidates: BoundaryCandidate[] = [];
  const seen = new Map<number, number>();

  const add = (index: number, penalty: number) => {
    if (index <= SMART_MIN_CHARS || index >= value.length - 1) return;
    const score =
      penalty +
      contextualBoundaryPenalty(value, index) +
      (winkWordBoundaryPenalty(value, index) ?? 0);
    const current = seen.get(index);
    if (current === undefined || score < current) {
      seen.set(index, score);
    }
  };

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (/[，,；;：:、—–]/u.test(char)) {
      if (
        (char === ',' || char === '，') &&
        /\d/u.test(value[index - 1] ?? '') &&
        /\d/u.test(value[index + 1] ?? '')
      ) {
        continue;
      }
      let end = index + 1;
      while (/\s/u.test(value[end] ?? '')) end += 1;
      add(end, 0);
      continue;
    }

    // A word gap is a valid fallback cut when the sentence has no punctuation
    // near the balanced position. It still has to be scored against the ideal
    // position; it is not a fixed "cut after this word" rule.
    if (/\s/u.test(char)) {
      add(index, 3);
      continue;
    }

    // CJK text has no spaces, so a character boundary is the only fallback.
    if (/[\u3000-\u9fff]/u.test(char)) {
      add(index + 1, 4);
    }
  }

  for (const [index, penalty] of seen) candidates.push({ index, penalty });
  return candidates.sort((a, b) => a.index - b.index);
}

function smartBoundaries(text: string): number[] {
  return smartBoundaryCandidates(text).map((candidate) => candidate.index);
}

function pickBalancedBoundary(
  candidates: BoundaryCandidate[],
  ideal: number,
  lower: number,
  upper: number
): number {
  let best = -1;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestPenalty = Number.POSITIVE_INFINITY;
  const consider = (candidate: BoundaryCandidate) => {
    if (candidate.index < lower || candidate.index > upper) return;
    const score = Math.abs(candidate.index - ideal) + candidate.penalty;
    if (
      score < bestScore ||
      (score === bestScore && candidate.penalty < bestPenalty)
    ) {
      best = candidate.index;
      bestScore = score;
      bestPenalty = candidate.penalty;
    }
  };
  for (const candidate of candidates) consider(candidate);
  if (best >= 0) return best;

  // Nothing near the ideal point: choose the least bad candidate that still
  // leaves enough text on both sides, rather than falling back to a hard cut.
  for (const candidate of candidates) consider(candidate);
  return best;
}

function buildBalancedSmartChunks(
  unit: Segment,
  text: string,
  count: number,
  candidates: BoundaryCandidate[]
): Segment[] | null {
  const cuts: number[] = [];
  let previous = 0;

  for (let index = 1; index < count; index += 1) {
    const ideal = (text.length * index) / count;
    const lower = previous + SMART_MIN_CHARS;
    const upper = text.length - SMART_MIN_CHARS * (count - index);
    const window = Math.max(18, Math.round(text.length / count / 2));
    let cut = pickBalancedBoundary(
      candidates,
      ideal,
      Math.max(lower, Math.round(ideal) - window),
      Math.min(upper, Math.round(ideal) + window)
    );
    if (cut < 0) {
      cut = pickBalancedBoundary(
        candidates,
        ideal,
        lower,
        upper
      );
    }
    if (cut <= previous || cut >= text.length) return null;
    cuts.push(cut);
    previous = cut;
  }

  if (cuts.length !== count - 1) return null;
  const sourceRanges: TextRange[] = [];
  let start = 0;
  for (const cut of cuts) {
    const range = trimRange(text, start, cut);
    if (!range.text) return null;
    sourceRanges.push(range);
    start = cut;
  }
  const tailRange = trimRange(text, start, text.length);
  if (!tailRange.text) return null;
  sourceRanges.push(tailRange);
  const sourceChunks = sourceRanges.map((range) => range.text);
  if (sourceChunks.some((chunk) => chunk.length > SMART_MAX_CHARS)) {
    return null;
  }

  const translations = splitTranslationByChunks(unit.translation, sourceChunks);
  return buildTimedSegments(unit, sourceRanges, translations);
}

const COORDINATOR_WORDS = new Set(['and', 'but', 'so', 'yet', 'or', 'nor']);
const CLAUSE_START_WORDS = new Set([
  'a', 'an', 'the', 'this', 'that', 'these', 'those', 'it', 'he', 'she',
  'they', 'we', 'you', 'i', 'there', 'here', 'his', 'her', 'their', 'our',
  'your', 'my', 'its', 'because', 'although', 'though', 'while', 'when',
  'where', 'whereas', 'if', 'since', 'after', 'before', 'until', 'unless',
  'which', 'who', 'whom', 'whose', 'however', 'therefore', 'meanwhile',
  'instead', 'otherwise', 'then', 'also', 'plus',
]);

/**
 * A comma inside a long sentence is only a card boundary when it separates
 * clauses. Commas between adjectives or list items ("natural, easy to
 * understand", "red, green, and blue") must not split the card.
 */
function isClauseCommaRule(text: string, commaIndex: number): boolean {
  const right = text.slice(commaIndex + 1).trimStart();
  if (!right) return false;
  const firstMatch = right.match(/^([A-Za-z']+)/u);
  if (!firstMatch) return false;
  const first = firstMatch[1].toLowerCase();
  if (COORDINATOR_WORDS.has(first)) {
    const rest = right.slice(firstMatch[1].length).trimStart();
    const second = rest.match(/^([A-Za-z']+)/u)?.[1]?.toLowerCase() ?? '';
    return CLAUSE_START_WORDS.has(second);
  }
  return CLAUSE_START_WORDS.has(first);
}

function clauseRanges(text: string): TextRange[] {
  const ranges: TextRange[] = [];
  const winkBoundaries = winkClauseCommaIndexes(text);
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (!/[;；,，]/u.test(char)) continue;
    if (
      (char === ',' || char === '，') &&
      /\d/u.test(text[index - 1] ?? '') &&
      /\d/u.test(text[index + 1] ?? '')
    ) {
      continue;
    }
    if (char === ',') {
      const isClause = winkBoundaries
        ? winkBoundaries.has(index)
        : isClauseCommaRule(text, index);
      if (!isClause) continue;
    }
    let end = index + 1;
    while (/\s/u.test(text[end] ?? '')) end += 1;
    const range = trimRange(text, start, end);
    if (range.text) ranges.push(range);
    start = end;
  }
  const tail = trimRange(text, start, text.length);
  if (tail.text) ranges.push(tail);
  return ranges.length > 1 ? ranges : [];
}

function mergeTinyClauses(text: string, ranges: TextRange[]): TextRange[] {
  const merged: TextRange[] = [];
  for (const range of ranges) {
    const previous = merged[merged.length - 1];
    if (previous) {
      const combined = trimRange(text, previous.start, range.end);
      const hasTinySide =
        previous.text.length < SMART_MIN_CHARS ||
        range.text.length < SMART_MIN_CHARS;
      if (hasTinySide) {
        merged[merged.length - 1] = combined;
        continue;
      }
    }
    merged.push(range);
  }
  return merged;
}

function splitForSmartByClauses(unit: Segment): Segment[] | null {
  const text = normalizeText(unit.text);
  const rawRanges = clauseRanges(text);
  if (rawRanges.length <= 1) return null;
  const ranges = mergeTinyClauses(text, rawRanges);
  if (ranges.length <= 1) return null;
  const sourceChunks = ranges.map((range) => range.text);
  const translations = splitTranslationByChunks(unit.translation, sourceChunks);
  const segments = buildTimedSegments(unit, ranges, translations);
  if (sourceChunks.some((chunk) => chunk.length > SMART_MAX_CHARS)) {
    return segments.flatMap((segment) =>
      segment.text.length > SMART_MAX_CHARS
        ? splitForSmartBalanced(segment)
        : [segment]
    );
  }
  return segments;
}

function splitForSmartBalanced(unit: Segment): Segment[] {
  const text = normalizeText(unit.text);
  if (!text) return [unit];
  const candidates = smartBoundaryCandidates(text);
  if (!candidates.length) return [unit];

  const wordCount = text.split(/\s+/u).filter(Boolean).length;
  const duration = Math.max(0, unit.end - unit.start);
  const desired = Math.max(
    1,
    Math.ceil(text.length / SMART_TARGET_CHARS),
    Math.ceil(wordCount / SMART_MAX_WORDS),
    Math.ceil(duration / SMART_MAX_DURATION)
  );
  const minimumChunks = Math.ceil(text.length / SMART_MAX_CHARS);
  const startCount = Math.max(desired, minimumChunks);

  for (let count = startCount; count <= startCount + 2; count += 1) {
    const chunks = buildBalancedSmartChunks(unit, text, count, candidates);
    if (chunks) return chunks;
  }
  return [unit];
}

function splitAtBoundaries(
  unit: Segment,
  boundaries: number[],
  maxChars: number,
  minChars: number
): Segment[] {
  const text = normalizeText(unit.text);
  if (!boundaries.length || text.length <= maxChars) return [unit];
  const sourceRanges: TextRange[] = [];
  let start = 0;

  while (start < text.length) {
    const remaining = trimRange(text, start, text.length);
    if (remaining.text.length <= maxChars) {
      if (remaining.text) sourceRanges.push(remaining);
      break;
    }
    const target = start + maxChars;
    let cut = -1;
    for (const boundary of boundaries) {
      if (boundary <= start + minChars) continue;
      if (boundary <= target) cut = boundary;
      else break;
    }
    if (cut < 0) {
      for (const boundary of boundaries) {
        if (boundary > target && boundary <= start + SMART_MAX_CHARS) {
          cut = boundary;
          break;
        }
      }
    }
    if (cut < 0) {
      if (remaining.text) sourceRanges.push(remaining);
      break;
    }
    const chunk = trimRange(text, start, cut);
    if (chunk.text) sourceRanges.push(chunk);
    start = cut;
  }

  if (sourceRanges.length <= 1) return [unit];
  const sourceChunks = sourceRanges.map((range) => range.text);
  const translations = splitTranslationByChunks(unit.translation, sourceChunks);
  return buildTimedSegments(unit, sourceRanges, translations);
}

function splitForSmart(unit: Segment): Segment[] {
  const duration = unit.end - unit.start;

  // A clause boundary is meaningful even in a short sentence: split it
  // before applying the length guard so "short sentence, second clause"
  // does not stay as one long card.
  const clauseSplit = splitForSmartByClauses(unit);
  if (clauseSplit && clauseSplit.length > 1) return clauseSplit;

  if (unit.text.length <= SMART_MAX_CHARS && duration <= 14) return [unit];

  const balanced = splitForSmartBalanced(unit);
  if (balanced.length > 1) return balanced;

  // Last-resort fallback for pathological text with no usable boundaries.
  return splitAtBoundaries(
    unit,
    smartBoundaries(unit.text),
    SMART_TARGET_CHARS,
    SMART_MIN_CHARS
  );
}

// L4：sentence 级 splitForSmart 缓存。既有 cueSegmentCache 只缓存单条 splitCue，
// 每次字幕进度更新后 groupSentences 出来的长句仍会重新跑 clauseRanges/balanced 切分。
const SMART_SENTENCE_CACHE_LIMIT = 4096;
const smartSentenceSplitCache = new Map<string, Segment[]>();

function splitForSmartCached(unit: Segment): Segment[] {
  const key = cueSegmentKey(unit);
  const hit = smartSentenceSplitCache.get(key);
  if (hit) {
    touchLru(smartSentenceSplitCache, key);
    return hit;
  }
  const computed = splitForSmart(unit);
  setLru(smartSentenceSplitCache, key, computed, SMART_SENTENCE_CACHE_LIMIT);
  return computed;
}
function limitWhole(unit: Segment): Segment[] {
  const duration = unit.end - unit.start;
  if (unit.text.length <= WHOLE_MAX_CHARS && duration <= WHOLE_MAX_DURATION) {
    return [unit];
  }
  // A sentence with no punctuation can be arbitrarily long in ASR tracks.
  // Only this emergency path cuts it, at clause punctuation when available.
  return splitAtBoundaries(
    unit,
    smartBoundaries(unit.text),
    WHOLE_MAX_CHARS,
    SMART_MIN_CHARS
  );
}

/**
 * Convert raw caption cues into display sentences.
 *
 * `smart` keeps a sentence whole while it fits; for a long sentence it derives
 * the number of cards from the total length and cuts near evenly spaced ideal
 * positions, preferring punctuation or a word gap. `whole` keeps one complete
 * sentence per card. Both modes first repair cues that begin or end in the
 * middle of a sentence, which is common in YouTube manual tracks.
 */
function toDisplayCues(segments: Segment[]): Cue[] {
  const displayCues: Cue[] = segments
    .map((segment) => {
      const speechStart = Number.isFinite(segment.speechStart)
        ? segment.speechStart!
        : segment.start;
      const speechEnd = Number.isFinite(segment.speechEnd)
        ? segment.speechEnd!
        : segment.end;
      return {
        start: Number(segment.start.toFixed(3)),
        end: Number(segment.end.toFixed(3)),
        text: normalizeText(segment.text),
        ...(segment.translation ? { translation: segment.translation } : {}),
        timingPrecision: segment.timingPrecision ?? 'cue',
        speechStart: Number(speechStart.toFixed(3)),
        speechEnd: Number(Math.max(speechStart, speechEnd).toFixed(3)),
      };
    })
    .filter(
      (cue) =>
        cue.text &&
        Number.isFinite(cue.start) &&
        Number.isFinite(cue.end) &&
        cue.end > cue.start
    );

  // Providers sometimes repeat the last translated word at the beginning of
  // the next cue ("目标：...") when a caption boundary falls mid-sentence.
  for (let index = 1; index < displayCues.length; index += 1) {
    const cue = displayCues[index];
    if (!cue.translation) continue;
    const stripped = stripRepeatedTranslationLead(
      cue.translation,
      displayCues[index - 1]?.translation
    );
    if (stripped && stripped !== cue.translation) {
      displayCues[index] = { ...cue, translation: stripped };
    }
  }
  return displayCues;
}

/**
 * Translation progress rewrites the cue array every ~300ms while only a dozen
 * lines actually changed. Re-splitting all 1400 cues (winkNLP tokenizing each
 * one) on every tick froze the player, so per-cue segments are memoized by the
 * exact fields the splitter reads. Only the cues whose translation just
 * arrived are recomputed.
 */
const CUE_SEGMENT_CACHE_LIMIT = 2400;
const cueSegmentCache = new Map<string, Segment[]>();

function cueSegmentKey(cue: Cue): string {
  return [
    cue.start,
    cue.end,
    cue.text,
    cue.translation ?? '',
    cue.timingPrecision ?? '',
    cue.tokens?.length ?? 0,
    cue.tokens?.[0]?.start ?? '',
    cue.tokens?.[cue.tokens.length - 1]?.end ?? '',
  ].join('\u0001');
}

function segmentsForCue(cue: Cue): Segment[] {
  const key = cueSegmentKey(cue);
  if (cueSegmentCache.has(key)) {
    const cached = cueSegmentCache.get(key) as Segment[];
    touchLru(cueSegmentCache, key);
    return cached;
  }
  const segments = splitCue(cue);
  // O-7: 只淘汰最久未使用的 cue 分段，保留长视频滚动中的热数据。
  setLru(cueSegmentCache, key, segments, CUE_SEGMENT_CACHE_LIMIT);
  return segments;
}

export function segmentSubtitleCues(
  cues: Cue[],
  mode: 'smart' | 'whole'
): Cue[] {
  if (!cues.length) return [];
  const segments = cues.flatMap(segmentsForCue);
  const sentences = groupSentences(segments);
  const output =
    mode === 'smart'
      ? sentences.flatMap(splitForSmartCached)
      : sentences.flatMap(limitWhole);
  return toDisplayCues(output);
}

/**
 * Apply an AI/text-provider segmentation plan to one complete cue. Chunks must
 * reproduce the cue text exactly (ignoring whitespace); timing, tokens and the
 * translation are kept through the same splitter used by local smart mode.
 */
export function segmentCueByChunks(cue: Cue, chunks: string[]): Cue[] | null {
  const text = normalizeText(cue.text);
  const normalizedChunks = chunks
    .map((chunk) => normalizeText(chunk))
    .filter(Boolean);
  if (!text || !normalizedChunks.length) return null;
  const compact = (value: string) => value.replace(/\s+/gu, '');
  if (compact(normalizedChunks.join('')) !== compact(text)) return null;
  const ranges = locatePieces(text, normalizedChunks);
  if (!ranges) return null;
  if (
    ranges[0].start !== 0 ||
    ranges[ranges.length - 1].end !== text.length
  ) {
    return null;
  }
  const unit: Segment = {
    start: cue.start,
    end: cue.end,
    text,
    translation: cue.translation,
    tokens: cue.tokens,
    timingPrecision:
      cue.timingPrecision === 'word' && cue.tokens?.length ? 'word' : 'cue',
    sourceStart: cue.start,
    sourceEnd: cue.end,
  };
  const translations = splitTranslationByChunks(cue.translation, normalizedChunks);
  return toDisplayCues(buildTimedSegments(unit, ranges, translations));
}
