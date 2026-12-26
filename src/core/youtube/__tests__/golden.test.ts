import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseCaptionText, parseJson3, parseSrv3, parseVtt, type RawCue } from '../index';

const fixtureDir = resolve(__dirname, '../../../../test/fixtures/youtube-data');

function readFixture(name: string): string {
  return readFileSync(resolve(fixtureDir, name), 'utf8');
}

function readExpected(name: string): RawCue[] {
  return JSON.parse(readFixture(name)) as RawCue[];
}

type GoldenCase = {
  name: string;
  input: string;
  expected: string;
  format: 'json3' | 'srv3' | 'vtt';
  language: string;
};

const goldenCases: GoldenCase[] = [
  {
    name: 'json3 word-level events keep word tokens and sentence grouping',
    input: 'json3-word-level.json',
    expected: 'json3-word-level.expected.json',
    format: 'json3',
    language: 'en',
  },
  {
    name: 'json3 duplicate rolling events are deduplicated',
    input: 'json3-rolling-dedup.json',
    expected: 'json3-rolling-dedup.expected.json',
    format: 'json3',
    language: 'en',
  },
  {
    name: 'srv3 timedtext keeps paragraph and word timings',
    input: 'srv3-basic.xml',
    expected: 'srv3-basic.expected.json',
    format: 'srv3',
    language: 'en',
  },
  {
    name: 'vtt with BOM, CRLF, numbered cues and bilingual lines',
    input: 'vtt-bilingual.vtt',
    expected: 'vtt-bilingual.expected.json',
    format: 'vtt',
    language: 'en',
  },
  {
    name: 'vtt rolling auto-captions with inline timestamps',
    input: 'vtt-rolling-inline.vtt',
    expected: 'vtt-rolling-inline.expected.json',
    format: 'vtt',
    language: 'en',
  },
  {
    name: 'vtt NOTE blocks and numeric cue identifiers produce no ghost cues',
    input: 'vtt-notes-numbered.vtt',
    expected: 'vtt-notes-numbered.expected.json',
    format: 'vtt',
    language: 'en',
  },
];

describe('youtube-data golden fixtures', () => {
  it.each(goldenCases)('$name', (testCase) => {
    const input = readFixture(testCase.input);
    const result =
      testCase.format === 'json3'
        ? parseJson3(JSON.parse(input) as unknown, testCase.language)
        : testCase.format === 'srv3'
          ? parseSrv3(input, testCase.language)
          : parseVtt(input, testCase.language);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual(readExpected(testCase.expected));
  });

  it.each(goldenCases)('auto-detects format for $input through parseCaptionText', (testCase) => {
    const input = readFixture(testCase.input);
    const result = parseCaptionText(input, testCase.language);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual(readExpected(testCase.expected));
  });

  it('reports parse failure for a json3 payload with non-array events', () => {
    const result = parseJson3(JSON.parse(readFixture('json3-invalid.json')) as unknown, 'en');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('parse');
    expect(result.error.code).toBe('invalid_json3');
  });

  it('reports parse failure for an srv3 document without timedtext', () => {
    const result = parseSrv3(readFixture('srv3-invalid.xml'), 'en');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('parse');
    expect(result.error.code).toBe('invalid_srv3');
  });

  it('reports parse failure for a non-vtt text payload', () => {
    const vtt = parseVtt(readFixture('vtt-invalid.txt'), 'en');
    expect(vtt.ok).toBe(false);
    if (!vtt.ok) expect(vtt.error.code).toBe('invalid_vtt');
    const auto = parseCaptionText(readFixture('vtt-invalid.txt'), 'en');
    expect(auto.ok).toBe(false);
    if (!auto.ok) expect(auto.error.code).toBe('unsupported_caption_format');
  });

  it('reports a parse error for malformed json text', () => {
    const result = parseCaptionText('{"events": [', 'en');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('parse');
    expect(result.error.code).toBe('invalid_json');
  });

  it('reports a parse error for an empty caption body', () => {
    const result = parseCaptionText('   ', 'en');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('empty_caption_text');
  });
});
