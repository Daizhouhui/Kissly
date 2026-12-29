import { normalizeText, normalizeTokens } from '../normalize';

describe('speaking/normalize', () => {
  it('returns an empty token array for empty or whitespace-only text', () => {
    expect(normalizeTokens('')).toEqual([]);
    expect(normalizeTokens('   \t\n ')).toEqual([]);
    expect(normalizeText('   ')).toBe('');
  });

  it('lowercases and strips surrounding punctuation', () => {
    expect(normalizeText('Hello, World!')).toBe('hello world');
    expect(normalizeTokens('HELLO.')).toEqual(['hello']);
  });

  it('keeps contractions together after dropping apostrophes', () => {
    expect(normalizeText("don't")).toBe('dont');
    expect(normalizeTokens("It's a don't")).toEqual(['its', 'a', 'dont']);
  });

  it('splits hyphenated compounds instead of gluing letters', () => {
    expect(normalizeTokens('state-of-the-art')).toEqual(['state', 'of', 'the', 'art']);
  });

  it('preserves digits as tokens', () => {
    expect(normalizeTokens('I have 2 apples')).toEqual(['i', 'have', '2', 'apples']);
  });

  it('preserves repeated words for the alignment layer to judge', () => {
    expect(normalizeTokens('the the cat')).toEqual(['the', 'the', 'cat']);
  });

  it('normalizes dashes and smart quotes', () => {
    expect(normalizeText('well—don’t')).toBe('well dont');
  });

  it('decomposes full-width glyphs via NFKC', () => {
    expect(normalizeText('ａｂｃ')).toBe('abc');
  });

  it('collapses multiple whitespace gaps', () => {
    expect(normalizeText('one   two\tthree')).toBe('one two three');
  });
});
