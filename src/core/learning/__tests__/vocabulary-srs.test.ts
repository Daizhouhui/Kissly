import {
  buildVocabularyWordSet,
  createFixedIntervalScheduler,
  createWordEntry,
  cueHasVocabularyWord,
  cueWordTokens,
  DAY_MS,
  defaultReviewScheduler,
  deriveLemma,
  dueWordCount,
  isWordDue,
  mergeWordEntry,
  normalizeWord,
  REVIEW_INTERVAL_DAYS,
  reviewQueue,
  sanitizeFilename,
  scheduleReview,
  shouldRenderRichOverlay,
  tokenKaraokeState,
  tokenizeText,
  vocabularyId,
  vocabularyKey,
  vocabularySummary,
  vocabularyToAnkiTsv,
  vocabularyToCsv,
  VOCABULARY_LIMIT,
  type ReviewScheduler,
  type WordEntry,
} from '../index';

describe('learning/vocabulary', () => {
  it('normalizes words and derives lemmas for common forms', () => {
    expect(normalizeWord('  Running! ')).toBe('running');
    expect(normalizeWord('café')).toBe('café');
    expect(normalizeWord('naïve')).toBe('naïve');
    expect(deriveLemma('studies')).toBe('study');
    expect(deriveLemma('ran')).toBe('run');
    expect(deriveLemma('children')).toBe('child');
    expect(deriveLemma('stopped')).toBe('stop');
    expect(deriveLemma('running')).toBe('run');
    expect(deriveLemma('making')).toBe('making');
    expect(deriveLemma('')).toBe('');
    expect(vocabularyKey('Running')).toBe('w:running');
    expect(vocabularyId('Running')).toBe(vocabularyId('running'));
  });

  it('creates a complete default word entry and respects the limit constant', () => {
    const entry = createWordEntry({
      word: 'Serendipity',
      meaning: '意外发现珍奇事物的能力',
      sentence: 'Serendipity is nice.',
      videoId: 'v1',
      now: 1000,
    });
    expect(entry.word).toBe('serendipity');
    expect(entry.mastery).toBe('new');
    expect(entry.reviewCount).toBe(0);
    expect(entry.createdAt).toBe(1000);
    expect(entry.updatedAt).toBe(1000);
    expect(entry.dueAt).toBe(1000);
    expect(entry.lemma).toBeUndefined();
    expect(VOCABULARY_LIMIT).toBe(2000);
  });

  it('merges patches without letting empty fields erase values', () => {
    const base = createWordEntry({ word: 'apple', meaning: '苹果', videoId: 'v', now: 10 });
    const merged = mergeWordEntry(base, {
      meaning: '',
      phoneticUs: '/ˈæp.əl/',
      updatedAt: 20,
    });
    expect(merged.meaning).toBe('苹果');
    expect(merged.phoneticUs).toBe('/ˈæp.əl/');
    expect(merged.updatedAt).toBe(20);
  });

  it('exports CSV with BOM and escaped quotes, and Anki TSV with tabs', () => {
    const entry = createWordEntry({
      word: 'say "hi"',
      meaning: '打招呼\n第二行',
      sentence: 'He said hi.',
      videoId: 'v2',
      now: 1,
    });
    const csv = vocabularyToCsv([entry]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('""');
    expect(csv).toContain('word,lemma,meaning');
    const tsv = vocabularyToAnkiTsv([entry]);
    expect(tsv).toContain('\t');
    expect(tsv).toContain('<br>');
    expect(tsv).toContain('Kissly new');
    expect(sanitizeFilename('a/b:c?')).toBe('a_b_c_');
    expect(sanitizeFilename('')).toBe('vocabulary');
  });

  it('keeps the CSV header unchanged and carries the new mastery values in CSV and Anki tags', () => {
    const reviewing = {
      ...createWordEntry({ word: 'alpha', meaning: 'a', videoId: 'v', now: 1 }),
      mastery: 'reviewing' as const,
    };
    const familiar = {
      ...createWordEntry({ word: 'beta', meaning: 'b', videoId: 'v', now: 1 }),
      mastery: 'familiar' as const,
    };
    const csv = vocabularyToCsv([reviewing, familiar]);
    expect(csv).toContain('word,lemma,meaning,sentence,sentenceTranslation,mastery,createdAt');
    expect(csv).toContain('reviewing');
    expect(csv).toContain('familiar');
    const tsv = vocabularyToAnkiTsv([reviewing, familiar]);
    expect(tsv).toContain('Kissly reviewing');
    expect(tsv).toContain('Kissly familiar');
  });

  it('CSV fields escape commas, quotes and CR/CRLF/LF newlines without breaking rows', () => {
    const entry = createWordEntry({
      word: 'comma, word',
      meaning: 'line1\r\nline2\ronly-cr',
      sentence: 'He said "hi"',
      videoId: 'v3',
      now: 1,
    });
    const csv = vocabularyToCsv([entry]);
    // Embedded newlines collapse to <br> so the row stays on one physical line.
    expect(csv).toContain('line1<br>line2<br>only-cr');
    // Comma lives inside a quoted field; doubled quotes stay RFC 4180 compliant.
    expect(csv).toContain('"comma, word"');
    expect(csv).toContain('"He said ""hi"""');
    // Body rows are CRLF-separated; no extra physical line breaks inside fields.
    const bodyRows = csv
      .replace(/^\uFEFF/, '')
      .split('\r\n')
      .filter(Boolean);
    expect(bodyRows).toHaveLength(2);
    for (const row of bodyRows) {
      expect(row).not.toContain('\n');
      expect(row).not.toContain('\r');
    }
  });

  it('Anki TSV normalizes CR-only newlines and keeps tabs as delimiters', () => {
    const entry = createWordEntry({
      word: 'cr case',
      meaning: '第一行\r第二行',
      sentence: 'Example sentence.',
      videoId: 'v4',
      now: 1,
    });
    const tsv = vocabularyToAnkiTsv([entry]);
    expect(tsv).toContain('第一行<br>第二行');
    expect(tsv).not.toContain('\r');
    expect(tsv).not.toContain('\n');
    expect(tsv.split('\t')).toHaveLength(3);
  });
});

describe('learning/srs', () => {
  const base = createWordEntry({ word: 'apple', meaning: '苹果', videoId: 'v', now: 0 });

  it('keeps the legacy fixed 1/3/7/15-day intervals for known', () => {
    expect([...REVIEW_INTERVAL_DAYS]).toEqual([1, 3, 7, 15]);
    const r1 = scheduleReview(base, 'known', 1000);
    expect(r1.mastery).toBe('known');
    expect(r1.dueAt).toBe(1000 + DAY_MS);
    const e2 = { ...base, ...r1 };
    const r2 = scheduleReview(e2, 'known', 2000);
    expect(r2.dueAt).toBe(2000 + 3 * DAY_MS);
    const e3 = { ...base, ...r2 };
    const r3 = scheduleReview(e3, 'known', 3000);
    expect(r3.dueAt).toBe(3000 + 7 * DAY_MS);
    const e4 = { ...base, ...r3 };
    const r4 = scheduleReview(e4, 'known', 4000);
    expect(r4.dueAt).toBe(4000 + 15 * DAY_MS);
    const r5 = scheduleReview({ ...base, ...r4 }, 'known', 5000);
    expect(r5.dueAt).toBe(5000 + 15 * DAY_MS);
  });

  it('resets fuzzy to learning and unknown to new, both due in one day', () => {
    const fuzzy = scheduleReview(base, 'fuzzy', 5000);
    expect(fuzzy.mastery).toBe('learning');
    expect(fuzzy.dueAt).toBe(5000 + DAY_MS);
    const unknown = scheduleReview({ ...base, reviewCount: 3 }, 'unknown', 6000);
    expect(unknown.mastery).toBe('new');
    expect(unknown.dueAt).toBe(6000 + DAY_MS);
    expect(unknown.reviewCount).toBe(4);
  });

  it('exposes a replaceable scheduler seam (FSRS reserved for wave 2)', () => {
    const scheduler = createFixedIntervalScheduler();
    expect(scheduler.id).toBe('fixed-1-3-7-15');
    expect(defaultReviewScheduler.id).toBe(scheduler.id);
    const custom: ReviewScheduler = {
      id: 'fake-fsrs',
      schedule: () => ({ mastery: 'known', reviewCount: 9, dueAt: 42, lastReviewedAt: 7 }),
    };
    expect(custom.schedule(base, 'known', 7).dueAt).toBe(42);
  });

  it('counts due words, builds the review queue and summarizes mastery', () => {
    const now = 10 * DAY_MS;
    const due: WordEntry = { ...base, word: 'due', id: 'w:due', dueAt: now - 1 };
    const later: WordEntry = {
      ...base,
      word: 'later',
      id: 'w:later',
      dueAt: now + 1000,
      mastery: 'known',
    };
    expect(isWordDue(due, now)).toBe(true);
    expect(isWordDue(later, now)).toBe(false);
    expect(dueWordCount([due, later], now)).toBe(1);
    const queue = reviewQueue([later, due], now);
    expect(queue.map((item) => item.word)).toEqual(['due']);
    const summary = vocabularySummary([due, later], now);
    expect(summary).toEqual({
      total: 2,
      due: 1,
      learning: 0,
      known: 1,
      new: 1,
      reviewing: 0,
      familiar: 0,
    });
  });

  it('counts reviewing and familiar entries in the summary separately', () => {
    const future = 10_000;
    const entries: WordEntry[] = [
      { ...base, word: 'r', id: 'w:r', mastery: 'reviewing', dueAt: future + 1000 },
      { ...base, word: 'f', id: 'w:f', mastery: 'familiar', dueAt: future + 1000 },
    ];
    expect(vocabularySummary(entries, future)).toEqual({
      total: 2,
      due: 0,
      learning: 0,
      known: 0,
      new: 0,
      reviewing: 1,
      familiar: 1,
    });
  });
});

describe('learning/tokens', () => {
  it('tokenizes text into word and separator tokens', () => {
    const tokens = tokenizeText("Hello, world! It's fine.");
    expect(tokens.filter((t) => t.isWord).map((t) => t.text)).toEqual([
      'Hello',
      'world',
      "It's",
      'fine',
    ]);
    expect(tokens[0]).toEqual({ text: 'Hello', index: 0, isWord: true });
    expect(tokens[1]).toEqual({ text: ', ', index: 5, isWord: false });
  });

  it('keeps accented Latin words as single word tokens', () => {
    const tokens = tokenizeText('Un café au lait, s’il vous plaît.');
    expect(tokens.filter((t) => t.isWord).map((t) => t.text)).toEqual([
      'Un',
      'café',
      'au',
      'lait',
      's’il',
      'vous',
      'plaît',
    ]);
  });

  it('uses timed cue tokens when they cover the full text, otherwise falls back', () => {
    const cue = {
      text: 'Hello world',
      tokens: [
        { text: 'Hello ', start: 0, end: 0.5 },
        { text: 'world', start: 0.6, end: 1.2 },
      ],
    };
    const wordTokens = cueWordTokens(cue).filter((t) => t.isWord);
    expect(wordTokens.length).toBe(2);
    expect(wordTokens[0].start).toBe(0);
    const state = tokenKaraokeState(wordTokens, 0.7, false);
    expect(state).toEqual(['past', 'current']);
    const noTiming = tokenKaraokeState(cueWordTokens({ text: 'a b' }), 0.2, true);
    expect(noTiming.every((s) => s === 'current')).toBe(true);
    const mismatched = cueWordTokens({
      text: 'Hello there',
      tokens: [{ text: 'x', start: 0, end: 1 }],
    });
    expect(mismatched.map((t) => t.text)).toEqual(['Hello', ' ', 'there']);
  });

  it('detects vocabulary hits and rich overlay requirements', () => {
    const set = buildVocabularyWordSet([
      createWordEntry({ word: 'World', meaning: '', videoId: 'v' }),
    ]);
    expect(set.has('w:world')).toBe(true);
    expect(cueHasVocabularyWord({ text: 'Hello world' }, set)).toBe(true);
    expect(cueHasVocabularyWord({ text: 'Hello there' }, set)).toBe(false);
    expect(cueHasVocabularyWord({ text: 'Hello world' }, new Set())).toBe(false);
    expect(
      shouldRenderRichOverlay({
        karaokeHighlight: false,
        hasKaraokeStates: true,
        vocabularyHighlight: true,
        hasVocabularyHit: true,
      }),
    ).toBe(true);
    expect(
      shouldRenderRichOverlay({
        karaokeHighlight: false,
        hasKaraokeStates: true,
        vocabularyHighlight: false,
        hasVocabularyHit: true,
      }),
    ).toBe(false);
  });
});
