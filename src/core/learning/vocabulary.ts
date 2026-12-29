import type { WordEntry } from './types';

/**
 * Vocabulary pure logic: normalization, ids, lightweight lemmatization, entry
 * construction, editing and export. No platform imports; runs in node tests.
 */

const IRREGULAR_LEMMAS: Record<string, string> = {
  am: 'be',
  is: 'be',
  are: 'be',
  was: 'be',
  were: 'be',
  been: 'be',
  being: 'be',
  has: 'have',
  had: 'have',
  having: 'have',
  does: 'do',
  did: 'do',
  done: 'do',
  went: 'go',
  gone: 'go',
  saw: 'see',
  seen: 'see',
  took: 'take',
  taken: 'take',
  made: 'make',
  said: 'say',
  knew: 'know',
  known: 'know',
  thought: 'think',
  came: 'come',
  got: 'get',
  gotten: 'get',
  gave: 'give',
  given: 'give',
  found: 'find',
  told: 'tell',
  felt: 'feel',
  left: 'leave',
  kept: 'keep',
  heard: 'hear',
  held: 'hold',
  brought: 'bring',
  bought: 'buy',
  wrote: 'write',
  written: 'write',
  spoke: 'speak',
  spoken: 'speak',
  ran: 'run',
  began: 'begin',
  begun: 'begin',
  better: 'good',
  best: 'good',
  worse: 'bad',
  worst: 'bad',
  children: 'child',
  people: 'person',
  men: 'man',
  women: 'woman',
  feet: 'foot',
  teeth: 'tooth',
  mice: 'mouse',
  geese: 'goose',
};

/** Lowercase, strip leading/trailing punctuation; keep inner hyphens/apostrophes. */
export function normalizeWord(word: string): string {
  return String(word ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[^\p{L}\p{M}]+|[^\p{L}\p{M}]+$/gu, '');
}

export function vocabularyKey(word: string): string {
  return `w:${normalizeWord(word)}`;
}

export function vocabularyId(word: string): string {
  return vocabularyKey(word);
}

/** Lightweight rule-based lemmatization: irregular table + common suffix rules. */
export function deriveLemma(word: string): string {
  const normalized = normalizeWord(word);
  if (!normalized) return '';
  if (IRREGULAR_LEMMAS[normalized]) return IRREGULAR_LEMMAS[normalized];
  if (normalized.length <= 3) return normalized;
  if (normalized.endsWith("'s") || normalized.endsWith('’s')) {
    return normalized.slice(0, -2);
  }
  if (normalized.endsWith('ies') && normalized.length > 4) {
    return `${normalized.slice(0, -3)}y`;
  }
  if (normalized.endsWith('ing') && normalized.length > 5) {
    const stem = normalized.slice(0, -3);
    if (/([b-df-hj-np-tv-z])\1$/.test(stem)) return stem.slice(0, -1);
    if (stem.endsWith('y') || stem.length <= 3) return normalized;
    return stem;
  }
  if (normalized.endsWith('ied') && normalized.length > 4) {
    return `${normalized.slice(0, -3)}y`;
  }
  if (normalized.endsWith('ed') && normalized.length > 4) {
    const stem = normalized.slice(0, -2);
    if (/([b-df-hj-np-tv-z])\1$/.test(stem)) return stem.slice(0, -1);
    if (stem.endsWith('i')) return `${stem.slice(0, -1)}y`;
    return stem;
  }
  if (normalized.endsWith('es') && normalized.length > 4) {
    if (/(s|x|z|ch|sh)es$/.test(normalized)) {
      return normalized.slice(0, -2);
    }
  }
  if (normalized.endsWith('s') && !normalized.endsWith('ss') && normalized.length > 3) {
    return normalized.slice(0, -1);
  }
  if (normalized.endsWith('er') && normalized.length > 5) {
    const stem = normalized.slice(0, -2);
    if (/([b-df-hj-np-tv-z])\1$/.test(stem)) return stem.slice(0, -1);
  }
  if (normalized.endsWith('est') && normalized.length > 6) {
    const stem = normalized.slice(0, -3);
    if (/([b-df-hj-np-tv-z])\1$/.test(stem)) return stem.slice(0, -1);
  }
  return normalized;
}

export type NewWordInput = {
  word: string;
  meaning: string;
  sentence?: string;
  sentenceTranslation?: string;
  videoId?: string;
  videoTitle?: string;
  tokenStart?: number;
  tokenEnd?: number;
  phoneticUs?: string;
  phoneticUk?: string;
  now?: number;
};

export function createWordEntry(input: NewWordInput): WordEntry {
  const normalized = normalizeWord(input.word);
  const now = input.now ?? Date.now();
  const lemma = deriveLemma(normalized);
  return {
    id: vocabularyId(normalized),
    word: normalized,
    lemma: lemma && lemma !== normalized ? lemma : undefined,
    phoneticUs: input.phoneticUs,
    phoneticUk: input.phoneticUk,
    meaning: String(input.meaning ?? '').trim(),
    sentence: String(input.sentence ?? '').trim(),
    sentenceTranslation: input.sentenceTranslation?.trim() || undefined,
    videoId: String(input.videoId ?? ''),
    videoTitle: input.videoTitle,
    tokenStart: input.tokenStart,
    tokenEnd: input.tokenEnd,
    createdAt: now,
    mastery: 'new',
    reviewCount: 0,
    dueAt: now,
    updatedAt: now,
  };
}

/** Merge fields from sync/local patches; empty fields never overwrite existing values. */
export function mergeWordEntry(base: WordEntry, patch: Partial<WordEntry>): WordEntry {
  const next: WordEntry = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || value === null || value === '') continue;
    (next as Record<string, unknown>)[key] = value;
  }
  next.updatedAt = Math.max(base.updatedAt ?? 0, patch.updatedAt ?? 0) || Date.now();
  return next;
}

export function sanitizeFilename(name: string): string {
  const cleaned = String(name ?? '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || 'vocabulary';
}

/** CSV export with header and quoted fields (UTF-8 BOM for Excel). */
export function vocabularyToCsv(entries: WordEntry[]): string {
  const header = [
    'word',
    'lemma',
    'meaning',
    'sentence',
    'sentenceTranslation',
    'mastery',
    'createdAt',
  ];
  const escape = (value: unknown) =>
    `"${String(value ?? '')
      .replace(/\r\n|\r|\n/g, '<br>')
      .replace(/"/g, '""')}"`;
  const rows = entries.map((entry) =>
    [
      entry.word,
      entry.lemma ?? '',
      entry.meaning,
      entry.sentence,
      entry.sentenceTranslation ?? '',
      entry.mastery,
      new Date(entry.createdAt || Date.now()).toISOString(),
    ]
      .map(escape)
      .join(','),
  );
  return `\uFEFF${header.join(',')}\r\n${rows.join('\r\n')}${rows.length ? '\r\n' : ''}`;
}

/** Anki-importable tab-separated text (Front \t Back \t Tags). */
export function vocabularyToAnkiTsv(entries: WordEntry[]): string {
  const clean = (value: unknown) =>
    String(value ?? '')
      .replace(/\t/g, ' ')
      .replace(/\r\n|\r|\n/g, '<br>')
      .trim();
  return entries
    .map((entry) => {
      const front =
        entry.lemma && entry.lemma !== entry.word
          ? `${clean(entry.word)} (${clean(entry.lemma)})`
          : clean(entry.word);
      const backParts = [
        clean(entry.meaning),
        entry.sentence
          ? `${clean(entry.sentence)}${
              entry.sentenceTranslation ? `<br>${clean(entry.sentenceTranslation)}` : ''
            }`
          : '',
      ].filter(Boolean);
      return `${front}\t${backParts.join('<br>')}\tKissly ${clean(entry.mastery)}`;
    })
    .join('\n');
}
