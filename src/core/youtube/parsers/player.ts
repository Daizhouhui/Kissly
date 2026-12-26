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
    return err(
      AppError.parse('player response has no videoDetails.videoId', {
        code: 'missing_video_details',
        details: {
          playabilityStatus: asString(asRecord(payload.playabilityStatus)?.status),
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
