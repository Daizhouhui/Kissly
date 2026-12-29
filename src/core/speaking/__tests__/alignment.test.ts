import { alignTokens, levenshtein } from '../alignment';

describe('speaking/alignment', () => {
  it('marks every token correct for an identical sequence', () => {
    const aligned = alignTokens(['i', 'am'], ['i', 'am']);
    expect(aligned.map((word) => word.status)).toEqual(['correct', 'correct']);
  });

  it('marks a mismatched token as substituted', () => {
    const aligned = alignTokens(['i', 'am', 'happy'], ['i', 'am', 'sad']);
    expect(aligned.map((word) => word.status)).toEqual(['correct', 'correct', 'substituted']);
    expect(aligned[2].reference).toBe('happy');
    expect(aligned[2].transcript).toBe('sad');
  });

  it('marks reference words absent from the transcript as missing', () => {
    const aligned = alignTokens(['i', 'am', 'happy'], ['i', 'am']);
    expect(aligned.map((word) => word.status)).toEqual(['correct', 'correct', 'missing']);
    expect(aligned[2].reference).toBe('happy');
    expect(aligned[2].transcript).toBeUndefined();
  });

  it('marks transcript-only words as inserted', () => {
    const aligned = alignTokens(['i', 'am'], ['i', 'am', 'happy']);
    expect(aligned.map((word) => word.status)).toEqual(['correct', 'correct', 'inserted']);
    expect(aligned[2].transcript).toBe('happy');
    expect(aligned[2].reference).toBeUndefined();
  });

  it('returns no alignment when both sequences are empty', () => {
    expect(alignTokens([], [])).toEqual([]);
  });

  it('marks every transcript word inserted when the reference is empty', () => {
    const aligned = alignTokens([], ['hello']);
    expect(aligned.map((word) => word.status)).toEqual(['inserted']);
  });

  it('surfaces a repeated spoken word as an insertion', () => {
    const aligned = alignTokens(['the', 'cat'], ['the', 'the', 'cat']);
    const statuses = aligned.map((word) => word.status);
    expect(statuses.filter((status) => status === 'correct')).toHaveLength(2);
    expect(statuses.filter((status) => status === 'inserted')).toHaveLength(1);
    const inserted = aligned.find((word) => word.status === 'inserted');
    expect(inserted?.transcript).toBe('the');
  });

  it('assigns stable indices to aligned tokens', () => {
    const aligned = alignTokens(['i', 'am', 'happy'], ['i', 'am', 'sad']);
    expect(aligned[2].referenceIndex).toBe(2);
    expect(aligned[2].transcriptIndex).toBe(2);
  });

  it('computes Levenshtein distance', () => {
    expect(levenshtein('abc', 'abc')).toBe(0);
    expect(levenshtein('abc', 'abd')).toBe(1);
    expect(levenshtein('', 'abc')).toBe(3);
  });
});
