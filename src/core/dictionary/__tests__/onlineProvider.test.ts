import type { HttpClient, HttpResponse } from '../../foundation/http';
import { createFreeDictionaryProvider, parseFreeDictionaryApi } from '../onlineProvider';

function jsonResponse(body: unknown, status = 200): HttpResponse {
  return {
    status,
    headers: {},
    text: typeof body === 'string' ? body : JSON.stringify(body),
    url: 'https://api.dictionaryapi.dev/',
  };
}

function fakeHttp(handler: (url: string) => HttpResponse | Promise<HttpResponse>): {
  http: HttpClient;
  calls: string[];
} {
  const calls: string[] = [];
  return {
    calls,
    http: {
      async request(url) {
        calls.push(url);
        return handler(url);
      },
    },
  };
}

const typicalPayload = [
  {
    word: 'run',
    phonetics: [
      { text: '/rʌn/', audio: 'https://api.dictionaryapi.dev/media/pronunciations/en/run-us.mp3' },
      { text: '/rʌn/', audio: 'https://api.dictionaryapi.dev/media/pronunciations/en/run-uk.mp3' },
    ],
    meanings: [
      {
        partOfSpeech: 'verb',
        definitions: [
          {
            definition: 'To move swiftly on foot.',
            example: 'I run every morning.',
            synonyms: ['sprint', 'dash'],
          },
        ],
        synonyms: ['race'],
      },
      {
        partOfSpeech: 'noun',
        definitions: [{ definition: 'An act of running.' }],
      },
    ],
  },
];

describe('dictionary onlineProvider parser', () => {
  it('parses phonetics, audio, senses and tags from a typical payload', () => {
    const entry = parseFreeDictionaryApi(typicalPayload);
    expect(entry).toEqual({
      word: 'run',
      phoneticUs: '/rʌn/',
      phoneticUk: '/rʌn/',
      audioUs: 'https://api.dictionaryapi.dev/media/pronunciations/en/run-us.mp3',
      audioUk: 'https://api.dictionaryapi.dev/media/pronunciations/en/run-uk.mp3',
      tags: ['verb', 'noun'],
      senses: [
        {
          pos: 'verb',
          definition: 'To move swiftly on foot.',
          example: 'I run every morning.',
          synonyms: ['sprint', 'dash', 'race'],
        },
        { pos: 'noun', definition: 'An act of running.' },
      ],
      source: 'free-dictionary-api',
    });
  });

  it('keeps an entry when only phonetics are present', () => {
    const entry = parseFreeDictionaryApi([{ phonetics: [{ text: '/həˈloʊ/', audio: '' }] }]);
    expect(entry?.phoneticUs).toBe('/həˈloʊ/');
    expect(entry?.senses).toEqual([]);
  });

  it('returns null for non-array, null or garbled payloads', () => {
    expect(parseFreeDictionaryApi(null)).toBeNull();
    expect(parseFreeDictionaryApi('nope')).toBeNull();
    expect(parseFreeDictionaryApi(42)).toBeNull();
    expect(parseFreeDictionaryApi([])).toBeNull();
    expect(parseFreeDictionaryApi([{ meanings: 'bad' }])).toBeNull();
  });

  it('skips malformed nested definitions without crashing', () => {
    const entry = parseFreeDictionaryApi([
      {
        word: 'run',
        meanings: [
          { partOfSpeech: 123, definitions: 'bad' },
          { partOfSpeech: 'verb', definitions: [{ definition: 42 }, {}, { definition: 'Valid' }] },
        ],
      },
    ]);
    expect(entry?.senses).toEqual([{ pos: 'verb', definition: 'Valid' }]);
  });
});

describe('dictionary onlineProvider client', () => {
  it('fetches and parses the online entry, encoding the word', async () => {
    const { http, calls } = fakeHttp(() => jsonResponse(typicalPayload));
    const provider = createFreeDictionaryProvider({ http });
    const entry = await provider.lookup('Run');
    expect(calls).toEqual(['https://api.dictionaryapi.dev/api/v2/entries/en/run']);
    expect(entry?.word).toBe('run');
  });

  it('returns null on 404 or non-200 status', async () => {
    const { http } = fakeHttp(() => jsonResponse('{}', 404));
    const provider = createFreeDictionaryProvider({ http });
    expect(await provider.lookup('missing')).toBeNull();

    const { http: http500 } = fakeHttp(() => jsonResponse('{}', 500));
    const failed = createFreeDictionaryProvider({ http: http500 });
    expect(await failed.lookup('missing')).toBeNull();
  });

  it('returns null on network or JSON failures without rethrowing', async () => {
    const { http: throwing } = fakeHttp(() => {
      throw new Error('network down');
    });
    const provider = createFreeDictionaryProvider({ http: throwing });
    expect(await provider.lookup('run')).toBeNull();

    const { http: badJson } = fakeHttp(() => jsonResponse('not json', 200));
    const bad = createFreeDictionaryProvider({ http: badJson });
    expect(await bad.lookup('run')).toBeNull();
  });

  it('skips the network call for empty tokens', async () => {
    const { http, calls } = fakeHttp(() => jsonResponse(typicalPayload));
    const provider = createFreeDictionaryProvider({ http });
    expect(await provider.lookup('   ')).toBeNull();
    expect(calls).toHaveLength(0);
  });
});
