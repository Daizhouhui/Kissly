import { evaluateTranscript } from '../scoring';

describe('speaking/scoring', () => {
  it('scores a perfect read at 1.0 with no timing evidence', () => {
    const score = evaluateTranscript({ reference: 'I am happy', transcript: 'I am happy' });
    expect(score.overall).toBeCloseTo(1, 5);
    expect(score.dimensions.completeness).toBeCloseTo(1, 5);
    expect(score.dimensions.accuracy).toBeCloseTo(1, 5);
    expect(score.dimensions.fluency).toBeNull();
    expect(score.fluencyReason).toBe('no-duration');
    expect(score.wer).toBe(0);
    expect(score.cer).toBe(0);
    expect(score.counts).toEqual({
      reference: 3,
      correct: 3,
      substituted: 0,
      missing: 0,
      inserted: 0,
    });
  });

  it('counts a missing reference word against completeness and accuracy', () => {
    const score = evaluateTranscript({
      reference: 'I am happy today',
      transcript: 'I am happy',
    });
    expect(score.counts.missing).toBe(1);
    expect(score.dimensions.completeness).toBeCloseTo(0.75, 5);
    expect(score.dimensions.accuracy).toBeCloseTo(0.75, 5);
    expect(score.wer).toBeCloseTo(0.25, 5);
    expect(score.overall).toBeCloseTo(0.75, 5);
  });

  it('keeps completeness high but marks inserted words in WER', () => {
    const score = evaluateTranscript({ reference: 'I am', transcript: 'I am happy' });
    expect(score.counts.inserted).toBe(1);
    expect(score.dimensions.completeness).toBeCloseTo(1, 5);
    expect(score.dimensions.accuracy).toBeCloseTo(1, 5);
    expect(score.wer).toBeCloseTo(0.5, 5);
  });

  it('treats a substitution as present but inaccurate', () => {
    const score = evaluateTranscript({ reference: 'I am happy', transcript: 'I am sad' });
    expect(score.counts.substituted).toBe(1);
    expect(score.dimensions.completeness).toBeCloseTo(1, 5);
    expect(score.dimensions.accuracy).toBeCloseTo(2 / 3, 5);
    expect(score.wer).toBeCloseTo(1 / 3, 5);
  });

  it('degrades to zero when the transcript is empty', () => {
    const score = evaluateTranscript({ reference: 'I am happy', transcript: '' });
    expect(score.dimensions.completeness).toBe(0);
    expect(score.dimensions.accuracy).toBe(0);
    expect(score.overall).toBe(0);
    expect(score.wer).toBeCloseTo(1, 5);
  });

  it('scores inserted extras when the reference is empty', () => {
    const score = evaluateTranscript({ reference: '', transcript: 'hello' });
    expect(score.counts.inserted).toBe(1);
    expect(score.dimensions.completeness).toBeCloseTo(1, 5);
    expect(score.dimensions.accuracy).toBeCloseTo(1, 5);
    expect(score.wer).toBeCloseTo(1, 5);
  });

  it('computes a character error rate on normalized text', () => {
    const score = evaluateTranscript({ reference: 'abc', transcript: 'abd' });
    expect(score.cer).toBeCloseTo(1 / 3, 5);
  });

  it('scores fluency from explicit duration and word timing', () => {
    const score = evaluateTranscript({
      reference: 'I am happy',
      transcript: 'I am happy',
      timing: {
        durationSeconds: 3,
        pauses: 0,
        words: [
          { text: 'i', start: 0, end: 1 },
          { text: 'am', start: 1, end: 2 },
          { text: 'happy', start: 2, end: 3 },
        ],
      },
    });
    expect(score.wpm).toBeCloseTo(60, 5);
    expect(score.dimensions.fluency).not.toBeNull();
    expect(score.dimensions.fluency).toBeCloseTo(0.8, 5);
    expect(score.overall).toBeCloseTo(0.94, 5);
  });

  it('infers duration from the last word end when explicit duration is absent', () => {
    const score = evaluateTranscript({
      reference: 'I am happy',
      transcript: 'I am happy',
      timing: {
        words: [
          { text: 'i', start: 0, end: 1 },
          { text: 'am', start: 1, end: 2 },
          { text: 'happy', start: 2, end: 2 },
        ],
      },
    });
    expect(score.wpm).toBeCloseTo(90, 5);
    expect(score.dimensions.fluency).not.toBeNull();
  });

  it('penalizes pauses beyond one per ten seconds', () => {
    const balanced = evaluateTranscript({
      reference: 'I am happy',
      transcript: 'I am happy',
      timing: { durationSeconds: 10, pauses: 1 },
    });
    const choppy = evaluateTranscript({
      reference: 'I am happy',
      transcript: 'I am happy',
      timing: { durationSeconds: 10, pauses: 5 },
    });
    expect(balanced.dimensions.fluency).not.toBeNull();
    expect(choppy.dimensions.fluency).not.toBeNull();
    expect(choppy.dimensions.fluency!).toBeLessThan(balanced.dimensions.fluency!);
  });

  it('never produces a score outside the 0..1 interval', () => {
    const score = evaluateTranscript({ reference: 'one two three', transcript: 'x y z w v' });
    expect(score.overall).toBeGreaterThanOrEqual(0);
    expect(score.overall).toBeLessThanOrEqual(1);
    expect(score.dimensions.completeness).toBeGreaterThanOrEqual(0);
    expect(score.dimensions.completeness).toBeLessThanOrEqual(1);
    expect(score.dimensions.accuracy).toBeGreaterThanOrEqual(0);
    expect(score.dimensions.accuracy).toBeLessThanOrEqual(1);
  });
});
