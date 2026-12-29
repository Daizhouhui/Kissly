import type { AppError, HttpClient, Logger } from '../../core/foundation';
import type { Settings } from '../../core/settings';
import {
  captionIsComplete,
  captionQualityScore,
  createVideoSource,
  InnertubeClient,
  pickCaptionTracks,
  type RawCue,
  type Track,
} from '../../core/youtube';
import type { RemoteCaptionResult } from '../state/captions';
import type { BridgeCaptionRequest } from '../state/controller';
import type { CaptionLoadFailure } from '../state/types';

export type RemoteCaptionLoaderDeps = {
  videoId: string;
  http: HttpClient;
  getSettings: () => Settings;
  logger?: Logger;
};

type CaptionFailure = { reason: CaptionLoadFailure; code: string };

/**
 * Maps a core youtube `AppError` onto a player caption failure while keeping
 * the raw error code so logs/diagnostics never lose the original cause.
 */
export function captionFailureForError(error: AppError): CaptionFailure {
  const code = error.code ?? error.kind;
  switch (code) {
    case 'login_required':
      return { reason: 'login-required', code };
    case 'age_check_required':
      return { reason: 'age-restricted', code };
    case 'video_unplayable':
      return { reason: 'video-unavailable', code };
    case 'no_caption_data':
      return { reason: 'no-captions', code };
    case 'ETIMEDOUT':
      return { reason: 'slow', code };
    default:
      if (error.kind === 'network') return { reason: 'offline', code };
      if (error.kind === 'parse') return { reason: 'parse', code };
      return { reason: 'unknown', code };
  }
}

const PERMANENT_PROVIDER_FAILURES: ReadonlySet<CaptionLoadFailure> = new Set([
  'video-unavailable',
  'login-required',
  'age-restricted',
]);

/**
 * Loads captions through the youtube-data provider first (metadata → caption
 * tracks → best-scoring cues), then falls back to the WebView bridge request
 * when the provider cannot reach the timedtext endpoint.
 */
export function createRemoteCaptionLoader(
  deps: RemoteCaptionLoaderDeps,
): (
  request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
) => Promise<RemoteCaptionResult> {
  const client = new InnertubeClient({ http: deps.http });
  const source = createVideoSource({ client });

  return async (requestBridge) => {
    const fail = (reason: CaptionLoadFailure, code: string): RemoteCaptionResult => {
      deps.logger?.warn('caption load failed', { videoId: deps.videoId, reason, code });
      return { ok: false, reason, code };
    };
    const settings = deps.getSettings();
    const lang = settings.learningLang || 'en';
    const preferred = lang.startsWith('en') ? 'en' : lang;
    let tracks: Track[] = [];
    let duration = 0;
    let visitorData: string | undefined;
    let providerFailure: CaptionFailure | null = null;
    let cueFailure: CaptionFailure | null = null;

    try {
      const meta = await source.getVideo(deps.videoId);
      if (meta.ok) {
        duration = meta.value.lengthSeconds;
        visitorData = meta.value.visitorData;
        tracks = pickCaptionTracks(meta.value.captionTracks, preferred);
      } else {
        providerFailure = captionFailureForError(meta.error);
        deps.logger?.warn('video meta failed', { videoId: deps.videoId }, meta.error);
      }
    } catch (error) {
      providerFailure = { reason: 'unknown', code: 'video_meta_threw' };
      deps.logger?.warn('video meta threw', { videoId: deps.videoId }, error);
    }

    let best: { track: Track; cues: RawCue[]; score: number } | null = null;
    for (const track of tracks) {
      try {
        const fetched = await source.fetchCues(track, {
          durationSeconds: duration,
          visitorData,
        });
        if (!fetched.ok) {
          if (!cueFailure) cueFailure = captionFailureForError(fetched.error);
          continue;
        }
        if (!fetched.value.length) {
          if (!cueFailure) cueFailure = { reason: 'no-captions', code: 'empty_cues' };
          continue;
        }
        const score = captionQualityScore(fetched.value, duration);
        if (!best || score > best.score) best = { track, cues: fetched.value, score };
        if (captionIsComplete(fetched.value, duration)) break;
      } catch (error) {
        if (!cueFailure) cueFailure = { reason: 'unknown', code: 'caption_fetch_threw' };
        deps.logger?.warn('caption track fetch failed', { language: track.languageCode }, error);
      }
    }
    if (best) {
      return {
        ok: true,
        cues: best.cues,
        trackKey: `${best.track.languageCode}:${best.track.kind ?? 'manual'}`,
        origin: 'provider',
      };
    }

    // A permanent provider verdict (login/age/unavailable) will not improve in
    // the WebView; return it immediately instead of waiting for a doomed bridge
    // caption timeout.
    if (providerFailure && PERMANENT_PROVIDER_FAILURES.has(providerFailure.reason)) {
      return fail(providerFailure.reason, providerFailure.code);
    }

    const bridgeResult = await requestBridge({
      lang: preferred,
      tracks: tracks.map((track) => ({
        baseUrl: track.baseUrl,
        languageCode: track.languageCode,
        name: track.name,
      })),
      videoId: deps.videoId,
    });
    if (bridgeResult.ok) return bridgeResult;
    if (providerFailure) {
      const reason = bridgeResult.reason === 'timeout' ? 'timeout' : providerFailure.reason;
      return fail(reason, providerFailure.code);
    }
    if (!tracks.length) {
      return fail('no-captions', cueFailure?.code ?? 'no_caption_tracks');
    }
    if (cueFailure) {
      return fail(cueFailure.reason, cueFailure.code);
    }
    return fail(
      bridgeResult.reason === 'timeout' ? 'timeout' : 'unknown',
      bridgeResult.code ?? 'caption_load_failed',
    );
  };
}
