import {
  computeActiveCueIndex,
  findCueIndexAt,
  lowerBoundStart,
  upperBoundStart,
} from '../cueIndex';

const cues = [{ start: 0 }, { start: 2 }, { start: 5.5 }, { start: 10 }, { start: 100 }];

describe('legacy cue-index oracle', () => {
  it('before the first cue returns -1', () => {
    expect(findCueIndexAt(cues, -5)).toBe(-1);
  });

  it('the first cue is active at zero', () => {
    expect(findCueIndexAt(cues, 0)).toBe(0);
  });

  it('an exact start selects that cue', () => {
    expect(findCueIndexAt(cues, 5.5)).toBe(2);
  });

  it('between cues selects the previous cue', () => {
    expect(findCueIndexAt(cues, 7)).toBe(2);
  });

  it('the 0.12s tolerance helps early playback ticks', () => {
    expect(findCueIndexAt(cues, 5.4)).toBe(2);
    expect(findCueIndexAt(cues, 5.3)).toBe(1);
  });

  it('after the last cue selects the last cue', () => {
    expect(findCueIndexAt(cues, 1000)).toBe(4);
  });

  it('an empty list returns -1', () => {
    expect(findCueIndexAt([], 3)).toBe(-1);
  });

  it('non-finite time returns -1', () => {
    expect(findCueIndexAt(cues, Number.NaN)).toBe(-1);
  });
});

describe('computeActiveCueIndex', () => {
  it('keeps the first cue active before its start', () => {
    expect(computeActiveCueIndex(cues, -5)).toBe(0);
    expect(computeActiveCueIndex(cues, 0.05)).toBe(0);
  });

  it('matches findCueIndexAt inside the timeline', () => {
    expect(computeActiveCueIndex(cues, 3)).toBe(1);
    expect(computeActiveCueIndex(cues, 99)).toBe(3);
  });

  it('returns -1 for an empty list', () => {
    expect(computeActiveCueIndex([], 3)).toBe(-1);
  });
});

describe('binary search bounds', () => {
  it('lowerBoundStart finds the first index with start >= value', () => {
    expect(lowerBoundStart(cues, -1)).toBe(0);
    expect(lowerBoundStart(cues, 0)).toBe(0);
    expect(lowerBoundStart(cues, 5.5)).toBe(2);
    expect(lowerBoundStart(cues, 6)).toBe(3);
    expect(lowerBoundStart(cues, 1000)).toBe(5);
  });

  it('upperBoundStart finds the first index with start > value', () => {
    expect(upperBoundStart(cues, 0)).toBe(1);
    expect(upperBoundStart(cues, 5.5)).toBe(3);
    expect(upperBoundStart(cues, 1000)).toBe(5);
  });
});
