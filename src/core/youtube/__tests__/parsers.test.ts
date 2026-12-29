import {
  parseCaptionText,
  parseJson3,
  parseSrv3,
  parseVtt,
  sortAndDedupeCues,
} from '../parsers';

function expectOk<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('expected ok result');
  return result.value;
}

describe('legacy parser oracle: subtitle-parser-fixtures', () => {
  it('parses BOM + CRLF + numbered bilingual VTT', () => {
    const bilingualVtt = expectOk(
      parseVtt(
        '\uFEFFWEBVTT\r\n\r\n1\r\n00:00:01.000 --> 00:00:03.000\r\nHello world\r\n你好，世界\r\n\r\n2\r\n00:00:04.500 --> 00:00:06.500\r\nSecond line\r\n第二行\r\n',
        'en',
      ),
    );
    expect(bilingualVtt).toHaveLength(2);
    expect(bilingualVtt[0].text).toMatch(/Hello world/);
    expect(bilingualVtt[0].text).toMatch(/你好，世界/);
    expect(bilingualVtt[0].start).toBe(1);
    expect(bilingualVtt[1].text.includes('第二行')).toBe(true);
  });

  it('keeps Japanese and Chinese without spaces intact', () => {
    const cjkVtt = expectOk(
      parseVtt(
        'WEBVTT\n\n00:00:00.000 --> 00:00:02.500\n今日はいい天気ですね。\n今天天气真好。\n',
        'ja',
      ),
    );
    expect(cjkVtt).toHaveLength(1);
    expect(cjkVtt[0].text).toMatch(/今日はいい天気ですね。/);
    expect(cjkVtt[0].text).toMatch(/今天天气真好。/);
    expect(cjkVtt[0].timingPrecision).toBe('cue');
  });

  it('does not duplicate the repeated line in rolling auto VTT', () => {
    const rollingVtt = expectOk(
      parseVtt(
        'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n<00:00:00.000>First <00:00:00.800>part\n\n00:00:02.000 --> 00:00:04.000\nFirst part\n<00:00:02.200>second <00:00:03.000>line\n',
        'en',
      ),
    );
    const rollingText = rollingVtt.map((cue) => cue.text).join(' ');
    expect(rollingVtt.length >= 1).toBe(true);
    expect((rollingText.match(/First/g) ?? []).length).toBe(1);
    expect(rollingText).toMatch(/second/);
  });

  it('parses srv3 timedtext XML', () => {
    const ttml = expectOk(
      parseSrv3(
        '<?xml version="1.0" encoding="utf-8"?><timedtext format="3"><body><p t="1000" d="2000"><s t="0">Hello</s><s t="500">world</s></p><p t="3500" d="1500">世界</p></body></timedtext>',
        'en',
      ),
    );
    expect(ttml.length >= 1).toBe(true);
    expect(ttml[0].start).toBe(1);
    expect(ttml[0].end >= 3).toBe(true);
    expect(ttml[0].text).toMatch(/Hello/);
    expect(ttml[0].text).toMatch(/world/);
    expect(ttml.map((cue) => cue.text).join(' ')).toMatch(/世界/);
  });

  it('auto-detects json3 payloads', () => {
    const autoDetected = expectOk(
      parseCaptionText(
        JSON.stringify({
          events: [{ tStartMs: 0, dDurationMs: 1200, segs: [{ utf8: 'Hi' }] }],
        }),
        'en',
      ),
    );
    expect(autoDetected).toHaveLength(1);
    expect(autoDetected[0].text).toBe('Hi');
  });
});

describe('legacy parser oracle: vtt-parse', () => {
  it('numbered VTT cues produce no ghost captions', () => {
    const cues = expectOk(
      parseVtt(
        [
          'WEBVTT',
          '',
          '1',
          '00:00:01.000 --> 00:00:02.000',
          'Hello world',
          '',
          '2',
          '00:00:03.000 --> 00:00:04.000',
          'Second line',
          '',
          '3',
          '00:00:05.500 --> 00:00:06.500',
          'Third line',
        ].join('\n'),
      ),
    );
    expect(cues.map((cue) => cue.text)).toEqual(['Hello world Second line', 'Third line']);
    expect(cues[0].start).toBe(1);
    expect(cues[0].end).toBe(4);
    expect(cues[1].start).toBe(5.5);
    expect(cues[1].end).toBe(6.5);
    expect(cues.some((cue) => /^\d+$/.test(cue.text))).toBe(false);
  });

  it('BOM + CRLF + multi-line NOTE blocks produce no ghost captions', () => {
    const cues = expectOk(
      parseVtt(
        '\uFEFFWEBVTT\r\n\r\nNOTE 这是注释\r\n第二行注释\r\n\r\n1\r\n00:00:05.000 --> 00:00:06.000\r\nWith note\r\n',
      ),
    );
    expect(cues.map((cue) => cue.text)).toEqual(['With note']);
    expect(cues[0].start).toBe(5);
    expect(cues[0].end).toBe(6);
  });

  it('parses a caption without trailing newline', () => {
    const cues = expectOk(parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nNo trailing newline'));
    expect(cues.map((cue) => cue.text)).toEqual(['No trailing newline']);
  });

  it('keeps YouTube inline time-tag rolling captions intact', () => {
    const cues = expectOk(
      parseVtt(
        [
          'WEBVTT',
          '',
          '00:00:01.000 --> 00:00:03.000',
          'first line',
          '<00:00:01.500><c>hello</c><00:00:02.000><c>world</c>',
        ].join('\n'),
      ),
    );
    const joined = cues.map((cue) => cue.text).join(' ');
    expect(joined.includes('hello')).toBe(true);
    expect(joined.includes('world')).toBe(true);
    expect(joined.includes('first line')).toBe(false);
  });

  it('does not strip numeric text in caption body position', () => {
    const cues = expectOk(
      parseVtt(
        [
          'WEBVTT',
          '',
          '00:00:01.000 --> 00:00:02.000',
          '2',
          'not an identifier',
          '',
          '00:00:03.000 --> 00:00:04.000',
          'Next',
        ].join('\n'),
      ),
    );
    expect(cues.some((cue) => cue.text.includes('2'))).toBe(true);
    expect(cues.some((cue) => cue.text.includes('Next'))).toBe(true);
  });
});

describe('legacy parser oracle: subtitle-timing parser portion', () => {
  it('preserves word tokens for json3 ASR events', () => {
    const parsed = expectOk(
      parseJson3(
        {
          events: [
            {
              tStartMs: 0,
              dDurationMs: 1200,
              segs: [
                { utf8: 'The', tOffsetMs: 0, acAsrConf: 1 },
                { utf8: 'quick', tOffsetMs: 300, acAsrConf: 1 },
                { utf8: 'fox', tOffsetMs: 700, acAsrConf: 1 },
              ],
            },
            {
              tStartMs: 1200,
              dDurationMs: 900,
              segs: [{ utf8: 'jumps.', tOffsetMs: 0, acAsrConf: 1 }],
            },
            {
              tStartMs: 2600,
              dDurationMs: 900,
              segs: [
                { utf8: 'Second', tOffsetMs: 0, acAsrConf: 1 },
                { utf8: 'sentence.', tOffsetMs: 500, acAsrConf: 1 },
              ],
            },
          ],
        },
        'en',
      ),
    );
    expect(parsed).toHaveLength(2);
    expect(parsed[0].timingPrecision).toBe('word');
    expect(parsed[0].tokens).toHaveLength(4);
    expect(parsed[0].tokens?.[0].start).toBe(0);
    expect(parsed[0].tokens?.[1].start).toBe(0.3);
    expect(parsed[0].tokens?.[2].start).toBe(0.7);
    expect(parsed[0].tokens?.[3].start).toBe(1.2);
    expect(parsed[0].tokens?.[3].end).toBe(2.1);
    expect(parsed[1].tokens?.[1].start).toBe(3.1);
    expect(parsed[1].tokens?.[1].end).toBe(3.5);
  });

  it('splits on a statistical pause boundary', () => {
    const pauseEvents = [];
    let pauseClock = 0;
    for (let index = 0; index < 18; index += 1) {
      if (index === 8) pauseClock += 650;
      pauseEvents.push({
        tStartMs: pauseClock,
        dDurationMs: 150,
        segs: [{ utf8: `word${index}`, tOffsetMs: 0, acAsrConf: 1 }],
      });
      pauseClock += 150 + 120;
    }
    const pauseParsed = expectOk(parseJson3({ events: pauseEvents }, 'en'));
    expect(pauseParsed).toHaveLength(2);
    expect(pauseParsed[0].text.startsWith('word0')).toBe(true);
    expect(pauseParsed[1].text.startsWith('word8')).toBe(true);
  });

  it('manual VTT never invents word timings', () => {
    const manual = expectOk(
      parseVtt(
        `WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nFirst line.\n\n00:00:02.000 --> 00:00:04.500\nSecond line continues here.\n`,
        'en',
      ),
    );
    expect(manual).toHaveLength(2);
    expect(manual[0].timingPrecision).toBe('cue');
    expect(manual[0].tokens).toBeUndefined();
  });

  it('inline-timed auto VTT keeps word tokens', () => {
    const autoVtt = expectOk(
      parseVtt(
        `WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n<00:00:00.000>Hello <00:00:00.600>world.\n`,
        'en',
      ),
    );
    expect(autoVtt).toHaveLength(1);
    expect(autoVtt[0].timingPrecision).toBe('word');
    expect(autoVtt[0].tokens).toHaveLength(2);
    expect(autoVtt[0].tokens?.[1].start).toBe(0.6);
  });
});

describe('parser edge cases', () => {
  it('decodes HTML entities and strips caption speaker markers', () => {
    const cues = expectOk(
      parseJson3(
        {
          events: [
            {
              tStartMs: 0,
              dDurationMs: 2000,
              segs: [
                { utf8: '&amp;', tOffsetMs: 0 },
                { utf8: '&lt;tag&gt;', tOffsetMs: 400 },
                { utf8: '&#65;', tOffsetMs: 800 },
              ],
            },
          ],
        },
        'en',
      ),
    );
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('& <tag> A');
  });

  it('drops non-speech markers like [Music] and >> markers', () => {
    const cues = expectOk(
      parseJson3(
        {
          events: [
            {
              tStartMs: 0,
              dDurationMs: 1000,
              segs: [{ utf8: '[Music]', tOffsetMs: 0 }],
            },
            {
              tStartMs: 1200,
              dDurationMs: 1000,
              segs: [{ utf8: '>>', tOffsetMs: 0 }],
            },
            {
              tStartMs: 2400,
              dDurationMs: 1000,
              segs: [{ utf8: '>> Hello there.', tOffsetMs: 0 }],
            },
          ],
        },
        'en',
      ),
    );
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('Hello there.');
  });

  it('joins CJK segments without spaces', () => {
    const cues = expectOk(
      parseJson3(
        {
          events: [
            {
              tStartMs: 0,
              dDurationMs: 1000,
              segs: [
                { utf8: '你好', tOffsetMs: 0 },
                { utf8: '世界', tOffsetMs: 500 },
              ],
            },
          ],
        },
        'zh-CN',
      ),
    );
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('你好世界');
  });

  it('expands multi-word ASR segments proportionally', () => {
    const cues = expectOk(
      parseJson3(
        {
          events: [
            {
              tStartMs: 0,
              dDurationMs: 1000,
              segs: [{ utf8: 'a bb ccc', tOffsetMs: 0, acAsrConf: 1 }],
            },
          ],
        },
        'en',
      ),
    );
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('a bb ccc');
    expect(cues[0].tokens).toHaveLength(3);
    expect(cues[0].tokens?.[0].start).toBe(0);
    expect(cues[0].tokens?.[2].end).toBe(1);
  });

  it('returns an empty ok list for empty valid payloads', () => {
    const json = expectOk(parseJson3({ events: [] }, 'en'));
    expect(json).toEqual([]);
    const srv = expectOk(parseSrv3('<timedtext><body></body></timedtext>', 'en'));
    expect(srv).toEqual([]);
    const vtt = expectOk(parseVtt('WEBVTT\n\n', 'en'));
    expect(vtt).toEqual([]);
  });

  it('returns parse errors for structurally invalid inputs', () => {
    const badJson = parseJson3([] as unknown, 'en');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.error.code).toBe('invalid_json3');

    const badSrv = parseSrv3('', 'en');
    expect(badSrv.ok).toBe(false);
    if (!badSrv.ok) expect(badSrv.error.code).toBe('empty_srv3');

    const badVtt = parseVtt('', 'en');
    expect(badVtt.ok).toBe(false);
    if (!badVtt.ok) expect(badVtt.error.code).toBe('empty_vtt');
  });

  it('parses SRT-style comma millisecond timestamps through the vtt parser', () => {
    const cues = expectOk(
      parseVtt(
        '1\n00:00:01,000 --> 00:00:02,500\nComma timings\n\n2\n00:00:04,000 --> 00:00:05,000\nSecond\n',
      ),
    );
    expect(cues).toHaveLength(2);
    expect(cues[0].start).toBe(1);
    expect(cues[0].end).toBe(2.5);
    expect(cues[1].start).toBe(4);
  });

  it('parses transcript XML through auto-detection', () => {
    const cues = expectOk(
      parseCaptionText('<transcript><text start="1.5" dur="2">Hello</text></transcript>', 'en'),
    );
    expect(cues).toEqual([]);
  });

  it('accepts VTT timestamps with 1-2 digit millisecond fractions', () => {
    const cues = expectOk(
      parseVtt(
        '1\n00:00:01.5 --> 00:00:02.25\nShort ms\n\n2\n00:00:03,7 --> 00:00:04,85\nSecond\n',
      ),
    );
    expect(cues[0].start).toBe(1.5);
    expect(cues[0].end).toBe(2.25);
    expect(cues[1].start).toBe(3.7);
    expect(cues[1].end).toBe(4.85);
  });

  it('sorts cues by start/end time and drops fully identical duplicates at the exit', () => {
    const cues = sortAndDedupeCues([
      { start: 6, end: 7, text: 'late', timingPrecision: 'cue' },
      { start: 0, end: 1, text: 'early', timingPrecision: 'cue' },
      { start: 0, end: 1, text: 'early', timingPrecision: 'cue' },
    ]);
    expect(cues.map((cue) => cue.text)).toEqual(['early', 'late']);
    expect(cues).toHaveLength(2);
  });

  it('removes fully identical duplicate cues at the json3 exit', () => {
    const cues = expectOk(
      parseJson3(
        {
          events: [
            { tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'same' }] },
            { tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'same' }] },
          ],
        },
        'en',
      ),
    );
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('same');
  });
});
