import { AppError, err, ok, type Result } from '../foundation/result';
import type { CaptionProvider, FetchCuesOptions, RawCue, Track, VideoMeta } from './types';
import { CaptionProviderError } from './types';
import { BROWSER_HEADERS, CAPTION_REQUEST_TIMEOUT_MS, InnertubeClient } from './client';
import { parseCaptionText } from './parsers/captionText';

export function pickCaptionTracks(tracks: Track[], preferredLanguage = 'en'): Track[] {
  if (!tracks.length) return [];
  const manual = tracks.filter((track) => (track.kind ?? '') !== 'asr');
  const auto = tracks.filter((track) => (track.kind ?? '') === 'asr');
  const preferred = preferredLanguage.toLowerCase().split('-')[0];
  const matches = (track: Track) =>
    track.languageCode.toLowerCase() === preferredLanguage.toLowerCase() ||
    track.languageCode.toLowerCase().split('-')[0] === preferred;
  const matchingManual = manual.filter(matches);
  const matchingAuto = auto.filter(matches);
  const candidates =
    matchingManual.length || matchingAuto.length
      ? [...matchingManual, ...matchingAuto]
      : [...manual, ...auto];
  const seen = new Set<string>();
  return candidates
    .filter((track) => {
      const key = `${track.languageCode}|${track.kind ?? 'manual'}|${track.baseUrl}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
}

export function pickCaptionTrack(tracks: Track[], preferredLanguage = 'en'): Track | null {
  return pickCaptionTracks(tracks, preferredLanguage)[0] ?? null;
}

/**
 * How much of the video the parsed cues actually cover. YouTube's ASR can
 * return a complete json3 track for one request and a truncated one for
 * another; coverage and end-time are therefore scored together.
 */
export function captionQualityScore(cues: RawCue[], durationSeconds = 0): number {
  if (!cues.length) return 0;
  const lastEnd = cues.reduce((max, cue) => Math.max(max, cue.end), 0);
  const covered = cues.reduce((sum, cue) => sum + Math.max(0, cue.end - cue.start), 0);
  const chars = cues.reduce((sum, cue) => sum + cue.text.length, 0);
  const duration = durationSeconds > 0 ? durationSeconds : Math.max(lastEnd, 1);
  let gapSeconds = 0;
  for (let index = 1; index < cues.length; index += 1) {
    const gap = cues[index].start - cues[index - 1].end;
    if (gap > 2.5) gapSeconds += gap;
  }
  const coverage = Math.min(1, covered / duration);
  const endRatio = Math.min(1, lastEnd / duration);
  return coverage * 100 + endRatio * 30 - gapSeconds * 0.5 + Math.min(chars, 20000) * 0.001;
}

export function captionIsComplete(cues: RawCue[], durationSeconds: number): boolean {
  if (!cues.length || durationSeconds <= 0) return false;
  const lastEnd = cues.reduce((max, cue) => Math.max(max, cue.end), 0);
  let gapSeconds = 0;
  for (let index = 1; index < cues.length; index += 1) {
    const gap = cues[index].start - cues[index - 1].end;
    if (gap > 2.5) gapSeconds += gap;
  }
  return lastEnd >= durationSeconds * 0.92 && gapSeconds <= Math.max(8, durationSeconds * 0.12);
}

export function withFormat(baseUrl: string, format: string): string {
  const clean = baseUrl.replace(/&amp;/g, '&');
  if (/[?&]fmt=/.test(clean)) {
    return clean.replace(/([?&])fmt=[^&]*/, `$1fmt=${format}`);
  }
  const joiner = clean.includes('?') ? '&' : '?';
  return `${clean}${joiner}fmt=${format}`;
}

export function withAndroidClient(baseUrl: string): string {
  const clean = baseUrl.replace(/&amp;/g, '&');
  if (/[?&]c=/.test(clean)) {
    return clean.replace(/([?&])c=[^&]*/, `$1c=ANDROID`);
  }
  const joiner = clean.includes('?') ? '&' : '?';
  return `${clean}${joiner}c=ANDROID`;
}

export type CaptionVariant = {
  label: string;
  rank: number;
  url: string;
};

export function captionVariants(baseUrl: string): CaptionVariant[] {
  return [
    { label: 'original', rank: 0, url: baseUrl },
    {
      label: 'json3-android',
      rank: 7,
      url: withAndroidClient(withFormat(baseUrl, 'json3')),
    },
    { label: 'json3', rank: 5, url: withFormat(baseUrl, 'json3') },
    {
      label: 'vtt-android',
      rank: 2,
      url: withAndroidClient(withFormat(baseUrl, 'vtt')),
    },
    { label: 'vtt', rank: 0, url: withFormat(baseUrl, 'vtt') },
    {
      label: 'srv3-android',
      rank: 4,
      url: withAndroidClient(withFormat(baseUrl, 'srv3')),
    },
    { label: 'srv3', rank: 3, url: withFormat(baseUrl, 'srv3') },
  ];
}

export type CaptionProviderDeps = {
  client: InnertubeClient;
  /** Override the preferred-format timeouts (tests use small values). */
  fastTimeoutMs?: number;
  slowTimeoutMs?: number;
};

export type CaptionProviderExtended = CaptionProvider & {
  listTracksResult(videoId: string): Promise<Result<Track[], AppError>>;
  fetchCuesResult(track: Track, options?: FetchCuesOptions): Promise<Result<RawCue[], AppError>>;
  metaResult(videoId: string): Promise<Result<VideoMeta, AppError>>;
};

type VariantResult = { cues: RawCue[]; score: number };

function captionHeaders(visitorData: string): Record<string, string> {
  return {
    ...BROWSER_HEADERS,
    'User-Agent': 'com.google.android.youtube/21.03.36 (Linux; U; Android 14) gzip',
    'X-Goog-Api-Format-Version': '2',
    ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
    Accept: 'application/json,text/xml,text/vtt,text/plain,*/*',
    Origin: 'https://m.youtube.com',
    Referer: 'https://m.youtube.com/',
  };
}

function raise(error: AppError): never {
  throw new CaptionProviderError(error);
}

export function createCaptionProvider(deps: CaptionProviderDeps): CaptionProviderExtended {
  const { client } = deps;
  const fastTimeout = deps.fastTimeoutMs ?? 4000;
  const slowTimeout = deps.slowTimeoutMs ?? CAPTION_REQUEST_TIMEOUT_MS;

  const metaResult = (videoId: string) => client.getVideoMeta(videoId);

  const listTracksResult = async (videoId: string): Promise<Result<Track[], AppError>> => {
    const meta = await metaResult(videoId);
    if (!meta.ok) return meta;
    return ok(meta.value.captionTracks);
  };

  const fetchVariant = async (
    variant: CaptionVariant,
    track: Track,
    options: FetchCuesOptions,
    timeoutMs: number,
  ): Promise<VariantResult | null> => {
    const url = variant.url;
    const response = await client.fetchText(url, {
      timeoutMs,
      headers: captionHeaders(options.visitorData ?? ''),
    });
    if (!response.ok) return null;
    if (response.value.status !== 200) return null;
    const text = response.value.text;
    if (!text.trim()) return null;
    const parsed = parseCaptionText(text, track.languageCode);
    if (!parsed.ok || !parsed.value.length) return null;
    return {
      cues: parsed.value,
      score: captionQualityScore(parsed.value, options.durationSeconds ?? 0) + variant.rank,
    };
  };

  const fetchCuesResult = async (
    track: Track,
    options: FetchCuesOptions = {},
  ): Promise<Result<RawCue[], AppError>> => {
    if (!track?.baseUrl) {
      return err(
        AppError.parse('caption track has no baseUrl', {
          code: 'invalid_track',
        }),
      );
    }
    const variants = captionVariants(track.baseUrl);
    const candidates: VariantResult[] = [];
    const durationSeconds = options.durationSeconds ?? 0;

    for (const variant of variants.slice(0, 2)) {
      const result = await fetchVariant(variant, track, options, fastTimeout);
      if (result) candidates.push(result);
      if (result && captionIsComplete(result.cues, durationSeconds)) {
        return ok(result.cues);
      }
    }

    const remaining = await Promise.all(
      variants.slice(2).map((variant) => fetchVariant(variant, track, options, slowTimeout)),
    );
    for (const result of remaining) {
      if (result) candidates.push(result);
    }
    const best = candidates.reduce<VariantResult | null>(
      (current, result) => (!current || result.score > current.score ? result : current),
      null,
    );
    if (best) return ok(best.cues);
    return err(
      AppError.parse('this video has no usable caption data', {
        code: 'no_caption_data',
      }),
    );
  };

  return {
    async listTracks(videoId: string): Promise<Track[]> {
      const result = await listTracksResult(videoId);
      if (!result.ok) raise(result.error);
      return result.value;
    },
    async fetchCues(track: Track): Promise<RawCue[]> {
      const result = await fetchCuesResult(track);
      if (!result.ok) raise(result.error);
      return result.value;
    },
    listTracksResult,
    fetchCuesResult,
    metaResult,
  };
}
