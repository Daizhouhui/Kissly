import {
  buildSubtitleExport,
  countExportableCues,
  cueExportLines,
  formatSrtTime,
  formatVttTime,
  sanitizeFilename,
  subtitleExportFilename,
  toSrt,
  toVtt,
} from '../export';
import type { Cue } from '../types';

const cues: Cue[] = [
  {
    start: 1.25,
    end: 3,
    text: 'Hello\nworld',
    translation: '你好',
  },
  { start: 4, end: 5, text: 'Second', translation: '' },
];

describe('subtitle export', () => {
  it('formats SRT and VTT timestamps', () => {
    expect(formatSrtTime(0)).toBe('00:00:00,000');
    expect(formatSrtTime(3661.234)).toBe('01:01:01,234');
    expect(formatSrtTime(-4)).toBe('00:00:00,000');
    expect(formatSrtTime(Number.NaN)).toBe('00:00:00,000');
    expect(formatVttTime(1.5)).toBe('00:00:01.500');
  });

  it('produces SRT output for bilingual, original and translation modes', () => {
    const bilingual = toSrt(cues, 'bilingual');
    expect(bilingual).toBe(
      '1\r\n00:00:01,250 --> 00:00:03,000\r\nHello world\r\n你好\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\nSecond\r\n',
    );
    expect(toSrt(cues, 'original')).toContain('Hello world');
    expect(toSrt(cues, 'original')).not.toContain('你好');
    expect(toSrt(cues, 'translation')).not.toContain('Second');
    expect(toSrt([], 'bilingual')).toBe('');
  });

  it('produces VTT output with the WEBVTT header', () => {
    const vtt = toVtt(cues, 'bilingual');
    expect(vtt.startsWith('WEBVTT\n\n')).toBe(true);
    expect(vtt).toContain('00:00:01.250 --> 00:00:03.000\nHello world\n你好');
    expect(toVtt([], 'bilingual')).toBe('WEBVTT\n\n');
  });

  it('escapes angle brackets and ampersands in VTT cue text but keeps SRT plain', () => {
    const markup = 'a <b>c</b> & d';
    const vtt = toVtt([{ start: 0, end: 1, text: markup }], 'original');
    expect(vtt).toContain('a &lt;b&gt;c&lt;/b&gt; &amp; d');
    const srt = toSrt([{ start: 0, end: 1, text: markup }], 'original');
    expect(srt).toContain('a <b>c</b> & d');
  });

  it('escapes standalone angle brackets in VTT and preserves apostrophes/quotes', () => {
    const vtt = toVtt(
      [{ start: 0, end: 1, text: 'a > b < c & d', translation: 'it\'s "quoted"' }],
      'bilingual',
    );
    expect(vtt).toContain('a &gt; b &lt; c &amp; d');
    expect(vtt).toContain('it\'s "quoted"');
    // Ampersand is escaped first so a literal "&lt;" is not double-mangled.
    const entity = toVtt([{ start: 0, end: 1, text: 'Tom & Jerry', translation: '' }], 'original');
    expect(entity).toContain('Tom &amp; Jerry');
  });

  it('uses minimum cue duration when end equals start', () => {
    const srt = toSrt([{ start: 1, end: 1, text: 'x' }], 'original');
    expect(srt).toContain('00:00:01,000 --> 00:00:01,001');
  });

  it('builds exports by format and cleans cue lines', () => {
    expect(buildSubtitleExport(cues, 'srt', 'original')).toBe(toSrt(cues, 'original'));
    expect(buildSubtitleExport(cues, 'vtt', 'translation')).toBe(toVtt(cues, 'translation'));
    expect(cueExportLines({ start: 0, end: 1, text: '  ', translation: 't' }, 'bilingual')).toEqual(
      ['t'],
    );
    expect(cueExportLines({ start: 0, end: 1, text: 'a\r\nb' }, 'original')).toEqual(['a b']);
  });

  it('builds a sanitized filename', () => {
    expect(subtitleExportFilename('My: Video/Title', 'zh-CN', 'srt', 'bilingual')).toBe(
      'My_ Video_Title.zh-CN.bilingual.srt',
    );
    expect(subtitleExportFilename('', '', 'vtt', 'original')).toBe(
      'kissly-subtitle.zh-CN.original.vtt',
    );
    expect(sanitizeFilename('  ', 'fallback')).toBe('fallback');
  });

  it('counts exportable cues honestly (legacy export oracle)', () => {
    const withTranslations = cues.map((cue) => ({
      ...cue,
      translation: `译:${cue.text}`,
    }));
    const counts = countExportableCues(
      [...withTranslations, { start: 71, end: 72, text: '', translation: '' }],
      'bilingual',
    );
    expect(counts.missingTranslation).toBe(0);
    expect(counts.translated).toBe(2);
    expect(counts.total).toBe(2);
    expect(
      countExportableCues(
        [
          { start: 0, end: 1, text: 'a', translation: '甲' },
          { start: 1, end: 2, text: 'b' },
          { start: 2, end: 3, text: '', translation: '' },
        ],
        'translation',
      ),
    ).toEqual({ total: 1, translated: 1, missingTranslation: 1 });
    expect(
      countExportableCues([{ start: 0, end: 1, text: '', translation: 'x' }], 'original').total,
    ).toBe(0);
  });
});
