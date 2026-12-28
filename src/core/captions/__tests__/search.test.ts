import {
  makeSnippet,
  matchCue,
  normalizeSearchQuery,
  searchCues,
  SEARCH_DEFAULT_LIMIT,
} from '../search';
import type { Cue } from '../types';

describe('legacy searchCues oracle (F-06)', () => {
  const cues: Cue[] = [
    { start: 0, end: 1, text: 'Hello World', translation: '你好世界' },
    { start: 1, end: 2, text: 'Bye', translation: '世界再见' },
  ];

  it('matches original and translation case-insensitively', () => {
    expect(searchCues(cues, '  ')).toHaveLength(0);
    const byOrig = searchCues(cues, 'hello');
    expect(byOrig).toHaveLength(1);
    expect(byOrig[0].index).toBe(0);
    expect(byOrig[0].field).toBe('original');
    const byTrans = searchCues(cues, '世界');
    expect(byTrans).toHaveLength(2);
    expect(searchCues(cues, 'x')).toHaveLength(0);
  });

  it('marks matches in both fields', () => {
    const both = searchCues([{ start: 0, end: 1, text: 'Milk', translation: 'milk tea' }], 'milk');
    expect(both).toHaveLength(1);
    expect(both[0].field).toBe('both');
  });

  it('normalizes queries and limits results', () => {
    expect(normalizeSearchQuery('  HeLLo ')).toBe('hello');
    const many = Array.from({ length: 10 }, (_, index) => ({
      start: index,
      end: index + 1,
      text: `line ${index}`,
    }));
    expect(searchCues(many, 'line', 3)).toHaveLength(3);
    expect(SEARCH_DEFAULT_LIMIT).toBe(60);
    expect(searchCues(many, 'line')).toHaveLength(10);
  });

  it('builds snippets around the match with ellipses', () => {
    const long = `${'a'.repeat(30)}needle${'b'.repeat(40)}`;
    const snippet = makeSnippet(long, 'needle');
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
    expect(snippet).toContain('needle');
    expect(makeSnippet('No match here', 'zzz')).toBe('No match here');
  });

  it('matchCue returns null for empty needles or misses', () => {
    expect(matchCue(cues[0], 0, '')).toBeNull();
    expect(matchCue(cues[0], 0, 'zzz')).toBeNull();
    expect(matchCue(cues[0], 0, 'world')?.field).toBe('original');
  });
});
