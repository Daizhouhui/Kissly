import type { HttpClient, Logger } from '../../core/foundation';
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

function failureForCode(code: string | undefined): CaptionLoadFailure {
  if (code === 'network') return 'offline';
  if (code === 'timeout') return 'slow';
  if (code === 'parse') return 'parse';
  return 'unknown';
}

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
    const settings = deps.getSettings();
    const lang = settings.learningLang || 'en';
    const preferred = lang.startsWith('en') ? 'en' : lang;
    let tracks: Track[] = [];
    let duration = 0;
    let visitorData: string | undefined;
    let providerFailure: CaptionLoadFailure | null = null;

    try {
      const meta = await source.getVideo(deps.videoId);
      if (meta.ok) {
        duration = meta.value.lengthSeconds;
        visitorData = meta.value.visitorData;
        tracks = pickCaptionTracks(meta.value.captionTracks, preferred);
      } else {
        providerFailure = failureForCode(meta.error.code);
        deps.logger?.warn('video meta failed', { videoId: deps.videoId }, meta.error);
      }
    } catch (error) {
      providerFailure = 'unknown';
      deps.logger?.warn('video meta threw', { videoId: deps.videoId }, error);
    }

    let best: { track: Track; cues: RawCue[]; score: number } | null = null;
    for (const track of tracks) {
      try {
        const fetched = await source.fetchCues(track, {
          durationSeconds: duration,
          visitorData,
        });
        if (!fetched.ok || !fetched.value.length) continue;
        const score = captionQualityScore(fetched.value, duration);
        if (!best || score > best.score) best = { track, cues: fetched.value, score };
        if (captionIsComplete(fetched.value, duration)) break;
      } catch (error) {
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
    if (providerFailure) return { ok: false, reason: providerFailure };
    if (!tracks.length) return { ok: false, reason: 'no-captions' };
    return { ok: false, reason: bridgeResult.reason === 'timeout' ? 'timeout' : 'unknown' };
  };
}
