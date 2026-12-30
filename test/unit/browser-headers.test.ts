import { BROWSER_HEADERS as LEGACY_HEADERS } from '../../src/core/http';
import { COMMON_BROWSER_HEADERS } from '../../src/core/foundation/http';
import { BROWSER_HEADERS as YOUTUBE_HEADERS } from '../../src/core/youtube/client';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('BROWSER_HEADERS shared constant (A-12)', () => {
  it('legacy http headers keep their exact shape', () => {
    expect(LEGACY_HEADERS).toEqual({
      'User-Agent': DESKTOP_UA,
      'Accept-Language': 'en-US,en;q=0.9',
    });
  });

  it('youtube client headers keep their exact shape', () => {
    expect(YOUTUBE_HEADERS).toEqual({
      Accept: 'application/json,text/plain,*/*',
      'Accept-Language': 'en-US,en;q=0.9',
    });
  });

  it('both call sites reference the shared Accept-Language source', () => {
    expect(Object.keys(COMMON_BROWSER_HEADERS)).toEqual(['Accept-Language']);
    expect(LEGACY_HEADERS['Accept-Language']).toBe(COMMON_BROWSER_HEADERS['Accept-Language']);
    expect(YOUTUBE_HEADERS['Accept-Language']).toBe(COMMON_BROWSER_HEADERS['Accept-Language']);
  });
});
