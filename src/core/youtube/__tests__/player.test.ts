import {
  extractInitialPlayerResponse,
  normalizeTrack,
  parsePlayerResponse,
} from '../parsers/player';

function playerPayload(overrides: Record<string, unknown> = {}): unknown {
  return {
    videoDetails: {
      videoId: 'vid123',
      title: 'Video title',
      author: 'Author',
      channelId: 'UC123',
      lengthSeconds: '245',
      thumbnail: {
        thumbnails: [{ url: 'https://img.test/small' }, { url: 'https://img.test/large' }],
      },
    },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [
          {
            baseUrl: '/api/timedtext?v=vid123&lang=en',
            languageCode: 'en',
            name: { simpleText: 'English' },
            kind: 'asr',
            isTranslatable: true,
          },
          {
            baseUrl: 'https://www.youtube.com/api/timedtext?v=vid123&lang=zh',
            languageCode: 'zh',
            name: { runs: [{ text: '中' }, { text: '文' }] },
          },
          { languageCode: 'fr' },
        ],
      },
    },
    responseContext: { visitorData: 'visitor-token' },
    ...overrides,
  };
}

describe('parsePlayerResponse', () => {
  it('normalizes video metadata and caption tracks', () => {
    const result = parsePlayerResponse(playerPayload());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      videoId: 'vid123',
      title: 'Video title',
      author: 'Author',
      channelId: 'UC123',
      lengthSeconds: 245,
      thumbnail: 'https://img.test/large',
      visitorData: 'visitor-token',
      captionTracks: [
        {
          baseUrl: 'https://www.youtube.com/api/timedtext?v=vid123&lang=en',
          languageCode: 'en',
          name: 'English',
          kind: 'asr',
          isTranslatable: true,
        },
        {
          baseUrl: 'https://www.youtube.com/api/timedtext?v=vid123&lang=zh',
          languageCode: 'zh',
          name: '中文',
          kind: undefined,
          isTranslatable: undefined,
        },
      ],
    });
  });

  it('falls back to the hqdefault thumbnail when no thumbnails exist', () => {
    const payload = playerPayload({
      videoDetails: {
        videoId: 'vid123',
        title: '',
        author: '',
        lengthSeconds: 'bad',
      },
      captions: undefined,
    });
    const result = parsePlayerResponse(payload);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.thumbnail).toBe('https://i.ytimg.com/vi/vid123/hqdefault.jpg');
    expect(result.value.lengthSeconds).toBe(0);
    expect(result.value.captionTracks).toEqual([]);
  });

  it('returns a parse error when videoDetails are missing', () => {
    const result = parsePlayerResponse({ playabilityStatus: { status: 'ERROR' } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('parse');
    expect(result.error.code).toBe('missing_video_details');
  });

  it('returns a parse error for non-object payloads', () => {
    const result = parsePlayerResponse('nope');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('invalid_player_response');
  });
});

describe('normalizeTrack', () => {
  it('returns null when baseUrl is missing', () => {
    expect(normalizeTrack({ languageCode: 'en' })).toBeNull();
    expect(normalizeTrack(null)).toBeNull();
  });

  it('defaults the track name to languageCode or Unknown', () => {
    const named = normalizeTrack({
      baseUrl: 'https://x.test/t',
      languageCode: 'en',
    });
    expect(named?.name).toBe('en');
    const unnamed = normalizeTrack({ baseUrl: 'https://x.test/t' });
    expect(unnamed?.name).toBe('Unknown');
  });
});

describe('extractInitialPlayerResponse', () => {
  it('extracts the embedded JSON object from a watch page', () => {
    const html = `<html><script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"abc"},"x":"}{"};</script></html>`;
    const payload = extractInitialPlayerResponse(html);
    expect(payload).toEqual({
      videoDetails: { videoId: 'abc' },
      x: '}{',
    });
  });

  it('handles escaped quotes inside strings', () => {
    const html = `ytInitialPlayerResponse = {"a":"quote \\" brace }","b":{"c":1}};`;
    expect(extractInitialPlayerResponse(html)).toEqual({
      a: 'quote " brace }',
      b: { c: 1 },
    });
  });

  it('returns null for pages without a player response', () => {
    expect(extractInitialPlayerResponse('<html></html>')).toBeNull();
    expect(extractInitialPlayerResponse('')).toBeNull();
    expect(extractInitialPlayerResponse('ytInitialPlayerResponse = null;')).toBeNull();
  });
});
