import { AppError } from '../../../core/foundation';
import type { Settings } from '../../../core/settings';
import type { RemoteCaptionResult } from '../../state/captions';
import type { BridgeCaptionRequest } from '../../state/controller';
import { createFakeHttp, response } from '../../../../test/support/fakeHttp';
import { captionFailureForError, createRemoteCaptionLoader } from '../captions';

const settings = { learningLang: 'en' } as unknown as Settings;

const playerWithTracks = JSON.stringify({
  videoDetails: { videoId: 'vid', title: 'Title', author: 'Author', lengthSeconds: '60' },
  captions: {
    playerCaptionsTracklistRenderer: {
      captionTracks: [
        {
          baseUrl: 'https://www.youtube.com/api/timedtext?v=vid&lang=en',
          languageCode: 'en',
          name: { simpleText: 'English' },
        },
      ],
    },
  },
});

const playerWithoutTracks = JSON.stringify({
  videoDetails: { videoId: 'vid', title: 'Title', author: 'Author', lengthSeconds: '60' },
});

function loaderFor(handler: Parameters<typeof createFakeHttp>[0]) {
  const { http, calls } = createFakeHttp(handler);
  const loader = createRemoteCaptionLoader({
    videoId: 'vid',
    http,
    getSettings: () => settings,
  });
  return { loader, calls };
}

describe('captionFailureForError', () => {
  it('maps every youtube error class to a distinct caption failure with the raw code', () => {
    expect(captionFailureForError(AppError.parse('x', { code: 'login_required' }))).toEqual({
      reason: 'login-required',
      code: 'login_required',
    });
    expect(captionFailureForError(AppError.parse('x', { code: 'age_check_required' }))).toEqual({
      reason: 'age-restricted',
      code: 'age_check_required',
    });
    expect(captionFailureForError(AppError.parse('x', { code: 'video_unplayable' }))).toEqual({
      reason: 'video-unavailable',
      code: 'video_unplayable',
    });
    expect(captionFailureForError(AppError.parse('x', { code: 'no_caption_data' }))).toEqual({
      reason: 'no-captions',
      code: 'no_caption_data',
    });
    expect(captionFailureForError(AppError.network('x', { code: 'ETIMEDOUT' }))).toEqual({
      reason: 'slow',
      code: 'ETIMEDOUT',
    });
    expect(
      captionFailureForError(AppError.network('x', { code: 'video_meta_unavailable' })),
    ).toEqual({ reason: 'offline', code: 'video_meta_unavailable' });
    expect(captionFailureForError(AppError.parse('x', { code: 'invalid_player_json' }))).toEqual({
      reason: 'parse',
      code: 'invalid_player_json',
    });
    expect(captionFailureForError(AppError.unknown('x'))).toEqual({
      reason: 'unknown',
      code: 'unknown',
    });
  });
});

describe('createRemoteCaptionLoader error classification', () => {
  it('returns age-restricted immediately without requesting captions from the bridge', async () => {
    const { loader, calls } = loaderFor(({ url }) => {
      if (url.includes('/youtubei/v1/player')) {
        return response(
          200,
          JSON.stringify({ playabilityStatus: { status: 'AGE_CHECK_REQUIRED' } }),
        );
      }
      return response(404, 'missing');
    });
    const requestBridge = jest.fn(async (): Promise<RemoteCaptionResult> => ({
      ok: false,
      reason: 'no-captions',
    }));
    const result = await loader(requestBridge);
    expect(result).toEqual({
      ok: false,
      reason: 'age-restricted',
      code: 'age_check_required',
    });
    expect(requestBridge).not.toHaveBeenCalled();
    expect(calls.some((call) => call.url.includes('/watch?'))).toBe(false);
  });

  it('returns login-required for sign-in gated videos', async () => {
    const { loader } = loaderFor(({ url }) => {
      if (url.includes('/youtubei/v1/player')) {
        return response(
          200,
          JSON.stringify({ error: { status: 'LOGIN_REQUIRED', code: 400, message: 'Sign in' } }),
        );
      }
      return response(404, 'missing');
    });
    const requestBridge = jest.fn(async (): Promise<RemoteCaptionResult> => ({
      ok: false,
      reason: 'no-captions',
    }));
    const result = await loader(requestBridge);
    expect(result).toEqual({ ok: false, reason: 'login-required', code: 'login_required' });
    expect(requestBridge).not.toHaveBeenCalled();
  });

  it('distinguishes video without caption tracks from network failures', async () => {
    const { loader } = loaderFor(({ url }) => {
      if (url.includes('/youtubei/v1/player')) return response(200, playerWithoutTracks);
      return response(404, 'missing');
    });
    const requestBridge = jest.fn(
      async (_input: BridgeCaptionRequest): Promise<RemoteCaptionResult> => ({
        ok: false,
        reason: 'no-captions',
      }),
    );
    const result = await loader(requestBridge);
    expect(result).toEqual({ ok: false, reason: 'no-captions', code: 'no_caption_tracks' });
    expect(requestBridge).toHaveBeenCalledTimes(1);
  });

  it('reports a network failure when caption tracks exist but every variant is unreachable', async () => {
    const { loader } = loaderFor(({ url }) => {
      if (url.includes('/youtubei/v1/player')) return response(200, playerWithTracks);
      throw new Error('offline');
    });
    const requestBridge = jest.fn(async (): Promise<RemoteCaptionResult> => ({
      ok: false,
      reason: 'no-captions',
    }));
    const result = await loader(requestBridge);
    expect(result).toEqual({
      ok: false,
      reason: 'offline',
      code: 'caption_network_failed',
    });
    expect(requestBridge).toHaveBeenCalledTimes(1);
  });

  it('keeps no-caption-data as a permanent no-captions verdict', async () => {
    const { loader } = loaderFor(({ url }) => {
      if (url.includes('/youtubei/v1/player')) return response(200, playerWithTracks);
      return response(404, 'not found');
    });
    const requestBridge = jest.fn(async (): Promise<RemoteCaptionResult> => ({
      ok: false,
      reason: 'unknown',
    }));
    const result = await loader(requestBridge);
    expect(result).toEqual({ ok: false, reason: 'no-captions', code: 'no_caption_data' });
  });

  it('reports offline metadata failures with the raw video_meta_unavailable code', async () => {
    const { loader } = loaderFor(() => {
      throw new Error('offline');
    });
    const requestBridge = jest.fn(async (): Promise<RemoteCaptionResult> => ({
      ok: false,
      reason: 'no-captions',
    }));
    const result = await loader(requestBridge);
    expect(result).toEqual({
      ok: false,
      reason: 'offline',
      code: 'video_meta_unavailable',
    });
  });

  it('returns provider cues without calling the bridge when tracks resolve', async () => {
    const completeText = `WEBVTT

00:00:00.000 --> 00:00:05.000
one

00:00:05.000 --> 00:00:10.000
two
`;
    const { loader } = loaderFor(({ url }) => {
      if (url.includes('/youtubei/v1/player')) return response(200, playerWithTracks);
      return response(200, completeText);
    });
    const requestBridge = jest.fn(async (): Promise<RemoteCaptionResult> => ({
      ok: false,
      reason: 'no-captions',
    }));
    const result = await loader(requestBridge);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.origin).toBe('provider');
      expect(result.cues.length).toBeGreaterThan(0);
    }
    expect(requestBridge).not.toHaveBeenCalled();
  });
});
