import { lookupLocalEntry, normalizeDictionaryToken } from '../localLookup';
import type { LocalDictionaryEntry } from '../types';

const entries: LocalDictionaryEntry[] = [
  {
    word: 'running',
    lemma: 'run',
    phonetic: 'rʌnɪŋ',
    translation: '跑；奔跑',
    tags: ['中考'],
    senses: [{ pos: 'verb', definition: '跑；奔跑' }],
    source: 'ecdict',
  },
  {
    word: 'ability',
    lemma: null,
    phonetic: null,
    translation: '能力',
    tags: null,
    senses: [{ definition: '能力' }],
    source: 'ecdict',
  },
];

describe('dictionary localLookup', () => {
  it('normalizes tokens to lowercase without edge whitespace', () => {
    expect(normalizeDictionaryToken('  Run ')).toBe('run');
    expect(normalizeDictionaryToken('')).toBe('');
  });

  it('matches the headword case-insensitively', () => {
    expect(lookupLocalEntry('Ability', entries)?.word).toBe('ability');
  });

  it('falls back to the lemma when the requested token is the headword lemma', () => {
    expect(lookupLocalEntry('run', entries)?.word).toBe('running');
  });

  it('returns null for unknown or empty tokens', () => {
    expect(lookupLocalEntry('zzznotaword', entries)).toBeNull();
    expect(lookupLocalEntry('   ', entries)).toBeNull();
    expect(lookupLocalEntry('', entries)).toBeNull();
  });
});
