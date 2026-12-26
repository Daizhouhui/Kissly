import { buildPlayerHref, parseWatchDeepLink, VIDEO_ID_PATTERN } from './parseWatchDeepLink';

describe('parseWatchDeepLink', () => {
  it('accepts a valid v parameter', () => {
    expect(parseWatchDeepLink({ v: 'dQw4w9WgXcQ' })).toEqual({ videoId: 'dQw4w9WgXcQ' });
  });

  it('prefers v over videoId and keeps title and startAt', () => {
    expect(
      parseWatchDeepLink({
        v: 'dQw4w9WgXcQ',
        videoId: 'aaaaaaaaaaa',
        title: '  Hello  ',
        startAt: '42',
      }),
    ).toEqual({ videoId: 'dQw4w9WgXcQ', title: 'Hello', startAt: '42' });
  });

  it('falls back to videoId when v is missing', () => {
    expect(parseWatchDeepLink({ videoId: 'abc_DEF-123' })).toEqual({ videoId: 'abc_DEF-123' });
  });

  it('takes the first item of array params', () => {
    expect(parseWatchDeepLink({ v: ['dQw4w9WgXcQ', 'other'] })).toEqual({ videoId: 'dQw4w9WgXcQ' });
  });

  it.each([
    ['missing', {}],
    ['too short', { v: 'abc' }],
    ['invalid characters', { v: 'abc$%^&*()' }],
    ['too long', { v: 'a'.repeat(33) }],
    ['empty title only', { title: 'x' }],
  ])('returns null for %s input', (_label, input) => {
    expect(parseWatchDeepLink(input)).toBeNull();
  });

  it('drops empty title and startAt', () => {
    expect(parseWatchDeepLink({ v: 'dQw4w9WgXcQ', title: '   ', startAt: '' })).toEqual({
      videoId: 'dQw4w9WgXcQ',
    });
  });

  it('builds the player href with encoded params', () => {
    expect(buildPlayerHref({ videoId: 'dQw4w9WgXcQ', title: 'A & B', startAt: '12' })).toBe(
      '/player?videoId=dQw4w9WgXcQ&title=A+%26+B&startAt=12',
    );
  });

  it('exposes the video id pattern', () => {
    expect(VIDEO_ID_PATTERN.test('dQw4w9WgXcQ')).toBe(true);
    expect(VIDEO_ID_PATTERN.test('bad id')).toBe(false);
  });
});
