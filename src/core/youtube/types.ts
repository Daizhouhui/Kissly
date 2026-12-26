import type { AppError, Result } from '../foundation/result';
import type { KeyValueStore } from '../foundation/kv';
import type { HttpClient, HttpBody, HttpResponse, RequestOptions } from '../foundation/http';

/**
 * Contracts of the youtube-data module. `Result`/`AppError`, `KeyValueStore`
 * and the HTTP client are foundation contracts (§6.1).
 */

export type { HttpClient, HttpBody, HttpResponse, RequestOptions };

export type CueToken = {
  text: string;
  start: number;
  end: number;
};

export type CueTimingPrecision = 'word' | 'cue';

/** Pure caption cue data. Extra timings are optional so manual tracks stay plain. */
export type RawCue = {
  start: number;
  end: number;
  text: string;
  tokens?: CueToken[];
  timingPrecision?: CueTimingPrecision;
};

export type Track = {
  baseUrl: string;
  languageCode: string;
  name: string;
  kind?: string;
  isTranslatable?: boolean;
};

export interface CaptionProvider {
  listTracks(videoId: string): Promise<Track[]>;
  fetchCues(track: Track): Promise<RawCue[]>;
}

export type VideoMeta = {
  videoId: string;
  title: string;
  author: string;
  channelId?: string;
  lengthSeconds: number;
  thumbnail: string;
  captionTracks: Track[];
  visitorData?: string;
};

export type VideoSummary = {
  videoId: string;
  title: string;
  channelId: string;
  channelTitle: string;
  published: number;
  thumbnail: string;
  isShort?: boolean;
};

export type ChannelSummary = {
  channelId: string;
  title: string;
  author: string;
};

export type FetchCuesOptions = {
  durationSeconds?: number;
  visitorData?: string;
};

export interface VideoSource {
  getVideo(videoId: string): Promise<Result<VideoMeta>>;
  getTracks(videoId: string): Promise<Result<Track[]>>;
  fetchCues(track: Track, options?: FetchCuesOptions): Promise<Result<RawCue[]>>;
  readonly captionProvider: CaptionProvider;
}

export type ListVideosOptions = {
  limit?: number;
  force?: boolean;
};

export interface ChannelSource {
  getChannel(channelId: string): Promise<Result<ChannelSummary>>;
  listVideos(channelId: string, options?: ListVideosOptions): Promise<Result<VideoSummary[]>>;
  listFeed(channelIds: string[], options?: ListVideosOptions): Promise<Result<VideoSummary[]>>;
}

export type CacheStore = KeyValueStore;

/** Error raised by the promise-shaped §6.1 provider methods. */
export class CaptionProviderError extends Error {
  readonly appError: AppError;

  constructor(appError: AppError) {
    super(appError.message);
    this.name = 'CaptionProviderError';
    this.appError = appError;
  }
}
