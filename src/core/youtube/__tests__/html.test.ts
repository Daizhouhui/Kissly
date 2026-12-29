import { decodeHtmlEntities, stripHtml } from '../html';
import { parseVtt } from '../parsers';

describe('legacy html-entities oracle', () => {
  it('decodes hexadecimal and astral numeric entities', () => {
    expect(decodeHtmlEntities('It&#x27;s')).toBe("It's");
    expect(decodeHtmlEntities('&#X2F;')).toBe('/');
    expect(decodeHtmlEntities('A&#128512;B')).toBe('A😀B');
    expect(decodeHtmlEntities('A&#x1F600;B')).toBe('A😀B');
    expect(decodeHtmlEntities('&#39;&apos;&quot;&lt;&gt;&nbsp;')).toBe("''\"<> ");
    expect(decodeHtmlEntities('&#x27;&#x2019;')).toBe("'’");
  });

  it('keeps invalid code points as raw text', () => {
    expect(decodeHtmlEntities('&#0;')).toBe('&#0;');
    expect(decodeHtmlEntities('&#x110000;')).toBe('&#x110000;');
    expect(decodeHtmlEntities('&#xD800;')).toBe('&#xD800;');
    expect(decodeHtmlEntities('&#55296;')).toBe('&#55296;');
  });

  it('stripHtml decodes once and does not double-decode &amp;lt;', () => {
    expect(stripHtml('<b>Hi&nbsp;there</b> &#x27;x&#x27; &#128512;')).toBe("Hi there 'x' 😀");
    expect(stripHtml('&amp;lt;b&amp;gt; &amp;')).toBe('&lt;b&gt; &');
    expect(stripHtml('a<br/>b<br>c')).toBe('a b c');
  });

  it('decodes entities in VTT cue text', () => {
    const result = parseVtt(
      [
        'WEBVTT',
        '',
        '1',
        '00:00:01.000 --> 00:00:02.500',
        'It&#x27;s 50&#37; &amp; rock &#128512; &#x1F600;',
        '',
        '2',
        '00:00:03.000 --> 00:00:04.000',
        'bad &#xD800; &amp;lt;tag&amp;gt;',
      ].join('\n'),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((cue) => cue.text)).toEqual([
      "It's 50% & rock 😀 😀 bad &#xD800; &lt;tag&gt;",
    ]);
  });

  it('keeps &#39; and decimal entities compatible', () => {
    expect(stripHtml('It&#39;s &#65;')).toBe("It's A");
    expect(decodeHtmlEntities('&#x1f44d;')).toBe('👍');
  });

  it('decodes common named punctuation and typographic entities', () => {
    expect(decodeHtmlEntities('&copy; &mdash; &bull; &rsquo; &hellip; &times;')).toBe(
      '© — • ’ … ×',
    );
    expect(decodeHtmlEntities('&eacute; &agrave; &ntilde; &middot; &raquo;')).toBe('é à ñ · »');
    expect(decodeHtmlEntities('&nbsp;x')).toBe(' x');
  });

  it('leaves unknown named entities and malformed numeric entities untouched', () => {
    expect(decodeHtmlEntities('&frob; &undefinedname;')).toBe('&frob; &undefinedname;');
  });

  it('does not double-decode entities that are themselves escaped', () => {
    expect(decodeHtmlEntities('&amp;copy;')).toBe('&copy;');
    expect(decodeHtmlEntities('&amp;mdash;')).toBe('&mdash;');
  });
});
