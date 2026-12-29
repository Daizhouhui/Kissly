import { AppError, err, ok, type Result } from '../../foundation/result';
import type { Track, VideoMeta } from '../types';
import {
  asArray,
  asFiniteNumber,
  asOptionalString,
  asRecord,
  asString,
  firstString,
  isRecord,
} from '../guards';

export function normalizeTrack(value: unknown): Track | null {
  const track = asRecord(value);
  if (!track || typeof track.baseUrl !== 'string') return null;
  const nameNode = asRecord(track.name);
  const runs = asArray(nameNode?.runs)
    .map((run) => asString(asRecord(run)?.text))
    .join('');
  const name = firstString(nameNode?.simpleText, runs, track.languageCode, 'Unknown');
  const baseUrl = track.baseUrl.startsWith('http')
    ? track.baseUrl
    : `https://www.youtube.com${track.baseUrl}`;
  return {
    baseUrl,
    languageCode: asString(track.languageCode),
    name,
    kind: asOptionalString(track.kind),
    isTranslatable: typeof track.isTranslatable === 'boolean' ? track.isTranslatable : undefined,
  };
}

export function mapPlayabilityStatus(status: string): string | null {
  switch (status) {
    case 'LOGIN_REQUIRED':
      return 'login_required';
    case 'AGE_CHECK_REQUIRED':
      return 'age_check_required';
    case 'UNPLAYABLE':
    case 'CONTENT_CHECK_REQUIRED':
      return 'video_unplayable';
    case 'LIVE_STREAM_OFFLINE':
      return 'live_stream_offline';
    case 'BLOCKED':
      return 'region_blocked';
    default:
      return null;
  }
}

/**
 * Converts an innerTube `error` envelope (`{ error: { status, code, message } }`
 * or `{ error: "..." }`) into an `AppError`, keeping the raw status/code in
 * `details` so callers can still tell login/age/unplayable failures apart.
 */
export function innertubeErrorFromPayload(payload: unknown): AppError | null {
  if (!isRecord(payload)) return null;
  const raw = payload.error;
  if (typeof raw === 'string') {
    if (!raw) return null;
    return AppError.parse('innertube player request returned an error', {
      code: 'innertube_error',
      details: { message: raw.slice(0, 120) },
    });
  }
  const node = asRecord(raw);
  if (!node) return null;
  const status = asString(node.status);
  const message = asString(node.message);
  const httpStatus = asFiniteNumber(node.code, 0);
  if (!status && !message && httpStatus <= 0) return null;
  const code = mapPlayabilityStatus(status) ?? 'innertube_error';
  return AppError.parse('innertube player request returned an error', {
    code,
    details: {
      status,
      httpStatus,
      ...(message ? { message: message.slice(0, 120) } : {}),
    },
  });
}

export function parsePlayerResponse(payload: unknown): Result<VideoMeta, AppError> {
  if (!isRecord(payload)) {
    return err(
      AppError.parse('player response is not an object', {
        code: 'invalid_player_response',
      }),
    );
  }
  const details = asRecord(payload.videoDetails);
  const videoId = asString(details?.videoId);
  if (!details || !videoId) {
    const playability = asRecord(payload.playabilityStatus);
    const status = asString(playability?.status);
    const reason = asString(playability?.reason);
    const mapped = mapPlayabilityStatus(status);
    if (mapped) {
      return err(
        AppError.parse('video is not playable', {
          code: mapped,
          details: {
            playabilityStatus: status,
            ...(reason ? { reason: reason.slice(0, 160) } : {}),
          },
        }),
      );
    }
    const innertubeError = innertubeErrorFromPayload(payload);
    if (innertubeError) return err(innertubeError);
    return err(
      AppError.parse('player response has no videoDetails.videoId', {
        code: 'missing_video_details',
        details: {
          playabilityStatus: status,
        },
      }),
    );
  }
  const captions = asRecord(payload.captions);
  const renderer = asRecord(captions?.playerCaptionsTracklistRenderer);
  const tracks = asArray(renderer?.captionTracks)
    .map(normalizeTrack)
    .filter((track): track is Track => track !== null);
  const thumbnails = asArray(asRecord(details.thumbnail)?.thumbnails);
  const lastThumb = asRecord(thumbnails[thumbnails.length - 1]);
  return ok({
    videoId,
    title: asString(details.title),
    author: asString(details.author),
    channelId: asOptionalString(details.channelId),
    lengthSeconds: asFiniteNumber(details.lengthSeconds, 0),
    thumbnail: firstString(lastThumb?.url, `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`),
    captionTracks: tracks,
    visitorData: asOptionalString(asRecord(payload.responseContext)?.visitorData),
  });
}

/**
 * Extract `ytInitialPlayerResponse = {...}` from a watch page. The value is
 * returned as `unknown` — callers must pass it through `parsePlayerResponse`.
 */
export function extractInitialPlayerResponse(html: string): unknown | null {
  if (typeof html !== 'string' || !html) return null;
  const markers = [
    'ytInitialPlayerResponse = ',
    'ytInitialPlayerResponse =',
    'ytInitialPlayerResponse=',
  ];
  for (const marker of markers) {
    const index = html.indexOf(marker);
    if (index === -1) continue;
    let start = index + marker.length;
    while (start < html.length && /[\s;]/.test(html[start])) start += 1;
    if (html[start] !== '{') continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < html.length; i += 1) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
      if (ch === '{') depth += 1;
      if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            const parsed: unknown = JSON.parse(html.slice(start, i + 1));
            return parsed;
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}
