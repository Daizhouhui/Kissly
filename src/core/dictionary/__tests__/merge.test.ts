import { mergeDictionaryCard } from '../merge';
import type { LocalDictionaryEntry, OnlineDictionaryEntry } from '../types';

const local: LocalDictionaryEntry = {
  word: 'run',
  lemma: 'run',
  phonetic: 'rʌn',
  translation: '跑；奔跑',
  tags: ['中考'],
  senses: [{ pos: 'verb', definition: '本地释义' }],
  source: 'ecdict',
};

const online: OnlineDictionaryEntry = {
  word: 'run',
  phoneticUs: '/rʌn/',
  phoneticUk: '/rʌn/',
  audioUs: 'https://x/run-us.mp3',
  audioUk: 'https://x/run-uk.mp3',
  tags: ['verb', 'noun'],
  senses: [{ pos: 'noun', definition: '在线释义' }],
  source: 'free-dictionary-api',
};

describe('dictionary merge', () => {
  it('falls back to the local entry when online is unavailable', () => {
    const card = mergeDictionaryCard(local, null);
    expect(card).toEqual({
      phoneticUs: 'rʌn',
      phoneticUk: undefined,
      audioUs: undefined,
      audioUk: undefined,
      tags: ['中考'],
      senses: [{ pos: 'verb', definition: '本地释义' }],
      localHit: true,
      localTranslation: '跑；奔跑',
    });
  });

  it('prefers online fields when both are present, falling back to local tags', () => {
    const card = mergeDictionaryCard(local, online);
    expect(card.phoneticUs).toBe('/rʌn/');
    expect(card.phoneticUk).toBe('/rʌn/');
    expect(card.audioUs).toBe('https://x/run-us.mp3');
    expect(card.senses).toEqual([{ pos: 'noun', definition: '在线释义' }]);
    expect(card.tags).toEqual(['verb', 'noun']);
    expect(card.localHit).toBe(true);
    expect(card.localTranslation).toBe('跑；奔跑');
  });

  it('keeps an online-only card without local translation', () => {
    const card = mergeDictionaryCard(null, online);
    expect(card.localHit).toBe(false);
    expect(card.localTranslation).toBeUndefined();
    expect(card.phoneticUs).toBe('/rʌn/');
  });

  it('produces an empty card when neither source has data', () => {
    const card = mergeDictionaryCard(null, null);
    expect(card).toEqual({
      phoneticUs: undefined,
      phoneticUk: undefined,
      audioUs: undefined,
      audioUk: undefined,
      tags: [],
      senses: [],
      localHit: false,
      localTranslation: undefined,
    });
  });
});
