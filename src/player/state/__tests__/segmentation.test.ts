import type { Cue, CueWindow } from '../../../core/captions';
import {
  activeWordIndex,
  cueKaraokeTokens,
  estimateWordTimings,
  hasTimedWords,
  karaokeStates,
  tokenizeKaraoke,
} from '../karaoke';
import {
  cleanCueText,
  endsSentence,
  joinSegmentText,
  segmentCues,
  segmentForCue,
  segmentIndexForCue,
  segmentRange,
  segmentSeparator,
  shouldMergeCue,
  startsClause,
} from '../segmentation';

function cue(start: number, end: number, text: string, extra: Partial<Cue> = {}): Cue {
  return { start, end, text, ...extra };
}

function windowOf(cues: Cue[], startIndex = 0): CueWindow {
  return {
    startIndex,
    endIndex: startIndex + cues.length - 1,
    anchorIndex: startIndex,
    cues,
  };
}

describe('sentence segmentation', () => {
  it('cleans cue text and joins with language-aware separators', () => {
    expect(cleanCueText('  <b>Hello</b>   world  ')).toBe('Hello world');
    expect(segmentSeparator('Hello', 'world')).toBe(' ');
    expect(segmentSeparator('Hello ', 'world')).toBe('');
    expect(segmentSeparator('你好', '世界')).toBe('');
    expect(segmentSeparator('Hello', '你好')).toBe('');
    expect(joinSegmentText('Hello', 'world')).toBe('Hello world');
    expect(joinSegmentText('你好', '世界')).toBe('你好世界');
    expect(joinSegmentText('', 'world')).toBe('world');
    expect(joinSegmentText('Hello', '')).toBe('Hello');
  });

  it('detects sentence endings and clause conjunctions', () => {
    expect(endsSentence('Hello.')).toBe(true);
    expect(endsSentence('Hello?"')).toBe(true);
    expect(endsSentence('你好！')).toBe(true);
    expect(endsSentence('Hello')).toBe(false);
    expect(startsClause('and then')).toBe(true);
    expect(startsClause('Because I said')).toBe(true);
    expect(startsClause('Hello')).toBe(false);
  });

  it('applies merge limits from the reference rules', () => {
    const base = { text: 'Hello', nextText: 'world', gapSec: 0.2, durationSec: 1 };
    expect(shouldMergeCue(base)).toBe(true);
    expect(shouldMergeCue({ ...base, gapSec: 1.3 })).toBe(false);
    expect(shouldMergeCue({ ...base, text: 'Hello.' })).toBe(false);
    expect(shouldMergeCue({ ...base, durationSec: 6 })).toBe(false);
    expect(shouldMergeCue({ ...base, text: 'a'.repeat(96) })).toBe(false);
    expect(
      shouldMergeCue({
        text: 'a'.repeat(32),
        nextText: 'and more',
        gapSec: 0.4,
        durationSec: 2,
      }),
    ).toBe(false);
    expect(
      shouldMergeCue({
        text: 'a'.repeat(32),
        nextText: 'and more',
        gapSec: 0.1,
        durationSec: 2,
      }),
    ).toBe(true);
    expect(shouldMergeCue({ ...base, text: '' })).toBe(false);
  });

  it('merges short cues into sentences and keeps global indices', () => {
    const cues = [
      cue(0, 2, 'Hello world'),
      cue(2.5, 4, 'Second line'),
      cue(4.2, 5, 'Third part.'),
      cue(5, 6, 'New sentence'),
      cue(8, 9, 'After a pause'),
    ];
    const segments = segmentCues(windowOf(cues, 10), 'smart');
    expect(segments).toHaveLength(3);
    expect(segments[0]).toMatchObject({
      startIndex: 10,
      endIndex: 12,
      start: 0,
      end: 5,
      text: 'Hello world Second line Third part.',
    });
    expect(segments[1]).toMatchObject({ startIndex: 13, endIndex: 13, text: 'New sentence' });
    expect(segments[2]).toMatchObject({ startIndex: 14, endIndex: 14, text: 'After a pause' });
    expect(segments[0].cues.map((item) => item.index)).toEqual([10, 11, 12]);
  });

  it('merges translations alongside original text', () => {
    const cues = [
      cue(0, 2, 'Hello', { translation: '你好' }),
      cue(2.2, 4, 'world', { translation: '世界' }),
    ];
    const [segment] = segmentCues(windowOf(cues), 'smart');
    expect(segment.text).toBe('Hello world');
    expect(segment.translation).toBe('你好世界');
  });

  it('keeps one cue per segment in whole mode and handles ai mode', () => {
    const cues = [cue(0, 2, 'Hello'), cue(2.2, 4, 'world')];
    expect(segmentCues(windowOf(cues), 'whole')).toHaveLength(2);
    expect(segmentCues(windowOf(cues), 'ai')).toHaveLength(1);
    expect(segmentCues(windowOf([]), 'smart')).toEqual([]);
  });

  it('maps cue indices to segments', () => {
    const segments = segmentCues(
      windowOf([cue(0, 2, 'Hello'), cue(2.2, 4, 'world'), cue(6, 8, 'Bye.')], 5),
      'smart',
    );
    expect(segmentIndexForCue(segments, 5)).toBe(0);
    expect(segmentIndexForCue(segments, 6)).toBe(0);
    expect(segmentIndexForCue(segments, 7)).toBe(1);
    expect(segmentIndexForCue(segments, 99)).toBe(-1);
    expect(segmentIndexForCue(segments, -1)).toBe(-1);
    expect(segmentForCue(segments, 7)?.text).toBe('Bye.');
    expect(segmentForCue(segments, 99)).toBeNull();
    expect(segmentRange(segments[0])).toEqual({ start: 0, end: 4 });
  });
});

describe('karaoke timing', () => {
  it('tokenizes Latin and CJK text while preserving the source', () => {
    const tokens = tokenizeKaraoke('Hello, world! 你好');
    expect(tokens.map((token) => token.text).join('')).toBe('Hello, world! 你好');
    expect(tokens.filter((token) => token.isWord).map((token) => token.text)).toEqual([
      'Hello',
      'world',
      '你',
      '好',
    ]);
  });

  it('estimates proportional word timings within the cue window', () => {
    const tokens = estimateWordTimings('Hello world', 10, 12);
    const words = tokens.filter((token) => token.isWord);
    expect(words[0].start).toBe(10);
    expect(words[0].end).toBeGreaterThan(10);
    expect(words[1].start).toBe(words[0].end);
    expect(words[1].end).toBe(12);
    expect(tokens.map((token) => token.text).join('')).toBe('Hello world');
    expect(estimateWordTimings('Hello', 5, 5).every((token) => token.start === undefined)).toBe(
      true,
    );
    expect(estimateWordTimings('', 0, 1)).toEqual([]);
  });

  it('prefers coherent real word timings and falls back when mismatched', () => {
    const real = cue(0, 2, 'Hello world', {
      tokens: [
        { text: 'Hello', start: 0, end: 0.8 },
        { text: ' world', start: 0.8, end: 2 },
      ],
    });
    const realTokens = cueKaraokeTokens(real);
    expect(realTokens[0]).toMatchObject({ text: 'Hello', start: 0, end: 0.8, isWord: true });
    expect(hasTimedWords(realTokens)).toBe(true);
    const mismatched = cue(0, 2, 'Hello world', {
      tokens: [{ text: 'Goodbye', start: 0, end: 1 }],
    });
    const estimated = cueKaraokeTokens(mismatched);
    expect(estimated.map((token) => token.text).join('')).toBe('Hello world');
    expect(estimated[0].start).toBe(0);
    const outOfRange = cue(0, 2, 'Hello', {
      tokens: [{ text: 'Hello', start: 5, end: 6 }],
    });
    expect(cueKaraokeTokens(outOfRange)[0].start).toBe(0);
    const speech = cue(0, 4, 'Hello', { speechEnd: 2 });
    expect(cueKaraokeTokens(speech).find((token) => token.isWord)?.end).toBe(2);
  });

  it('tracks the active word with a small lead and holds between words', () => {
    const tokens = [
      { text: 'one', start: 0, end: 1, isWord: true },
      { text: ' ', isWord: false },
      { text: 'two', start: 2, end: 3, isWord: true },
      { text: ' ', isWord: false },
      { text: 'three', start: 4, end: 5, isWord: true },
    ];
    expect(activeWordIndex(tokens, -1)).toBe(-1);
    expect(activeWordIndex(tokens, 0)).toBe(0);
    expect(activeWordIndex(tokens, 1.5)).toBe(0);
    expect(activeWordIndex(tokens, 2 - 0.05)).toBe(2);
    expect(activeWordIndex(tokens, 99)).toBe(4);
    expect(activeWordIndex(tokens, Number.NaN)).toBe(-1);
    const states = karaokeStates(tokens, 2.01);
    expect(states).toEqual(['past', 'future', 'current', 'future', 'future']);
    const estimated = estimateWordTimings('one two three', 0, 3);
    expect(activeWordIndex(estimated, 0.01)).toBe(0);
    expect(activeWordIndex(estimated, 2.5)).toBe(4);
  });

  it('highlights the whole cue when no timing exists', () => {
    const tokens = tokenizeKaraoke('Hello world');
    expect(hasTimedWords(tokens)).toBe(false);
    expect(karaokeStates(tokens, 1)).toEqual(['current', 'current', 'current']);
  });
});
