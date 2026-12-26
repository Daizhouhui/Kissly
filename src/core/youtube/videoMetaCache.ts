import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, toAppError, type Result } from '../foundation/result';
import type { VideoMeta } from './types';

export type VideoInfo = {
  videoId: string;
  title: string;
  author: string;
  channelId?: string;
  lengthSeconds: number;
  thumbnail: string;
};

export const VIDEO_INFO_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const VIDEO_META_CACHE_PREFIX = 'video-meta:';

export function videoMetaCacheKey(videoId: string): string {
  return `${VIDEO_META_CACHE_PREFIX}${videoId}`;
}

/** Keep only stable fields. Caption URLs are signed and must stay fresh. */
export function videoInfoFromMeta(
  meta: Pick<
    VideoMeta,
    'videoId' | 'title' | 'author' | 'channelId' | 'lengthSeconds' | 'thumbnail'
  >,
): VideoInfo {
  return {
    videoId: meta.videoId,
    title: typeof meta.title === 'string' ? meta.title : '',
    author: typeof meta.author === 'string' ? meta.author : '',
    channelId: typeof meta.channelId === 'string' && meta.channelId ? meta.channelId : undefined,
    lengthSeconds:
      typeof meta.lengthSeconds === 'number' && meta.lengthSeconds > 0 ? meta.lengthSeconds : 0,
    thumbnail: typeof meta.thumbnail === 'string' ? meta.thumbnail : '',
  };
}

export function normalizeVideoInfo(value: unknown): VideoInfo | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.videoId !== 'string' || !raw.videoId) return null;
  return {
    videoId: raw.videoId,
    title: typeof raw.title === 'string' ? raw.title : '',
    author: typeof raw.author === 'string' ? raw.author : '',
    channelId: typeof raw.channelId === 'string' && raw.channelId ? raw.channelId : undefined,
    lengthSeconds:
      typeof raw.lengthSeconds === 'number' && raw.lengthSeconds > 0 ? raw.lengthSeconds : 0,
    thumbnail: typeof raw.thumbnail === 'string' ? raw.thumbnail : '',
  };
}

type TimedVideoInfo = { at?: unknown; value?: unknown };

export type VideoInfoCacheDeps = {
  kv: KeyValueStore;
  clock?: Clock;
  logger?: Logger;
  ttlMs?: number;
};

export type VideoInfoCache = {
  load(videoId: string): Promise<Result<VideoInfo | null, AppError>>;
  save(videoId: string, meta: VideoMeta): Promise<Result<void, AppError>>;
  remove(videoId: string): Promise<Result<void, AppError>>;
};

/**
 * KV-backed video metadata cache. Payloads keep the legacy `{ at, value }`
 * shape and logical key `video-meta:<videoId>` so entries written by the
 * previous app version stay readable through the namespaced KV adapter.
 */
export function createVideoInfoCache(deps: VideoInfoCacheDeps): VideoInfoCache {
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger;
  const ttl = deps.ttlMs ?? VIDEO_INFO_TTL_MS;

  const load = async (videoId: string): Promise<Result<VideoInfo | null, AppError>> => {
    const id = String(videoId ?? '').trim();
    if (!id) return ok(null);
    const key = videoMetaCacheKey(id);
    try {
      const entry = await deps.kv.get<TimedVideoInfo>(key);
      if (!entry || typeof entry.at !== 'number' || !entry.at) return ok(null);
      if (clock.now() - entry.at > ttl) {
        void deps.kv.delete(key).catch((error: unknown) => {
          logger?.warn('video meta cache stale delete failed', { key }, error);
        });
        return ok(null);
      }
      const info = normalizeVideoInfo(entry.value);
      return ok(info && info.videoId === id ? info : null);
    } catch (error) {
      const appError = toAppError(error, 'storage');
      logger?.warn('video meta cache read failed', { key }, appError);
      return err(appError);
    }
  };

  const save = async (videoId: string, meta: VideoMeta): Promise<Result<void, AppError>> => {
    const id = String(videoId ?? '').trim();
    if (!id) {
      return err(AppError.parse('videoId is required', { code: 'invalid_video_id' }));
    }
    const key = videoMetaCacheKey(id);
    try {
      await deps.kv.set(key, { at: clock.now(), value: videoInfoFromMeta(meta) });
      return ok(undefined);
    } catch (error) {
      const appError = toAppError(error, 'storage');
      logger?.warn('video meta cache write failed', { key }, appError);
      return err(appError);
    }
  };

  const remove = async (videoId: string): Promise<Result<void, AppError>> => {
    const id = String(videoId ?? '').trim();
    if (!id) return ok(undefined);
    const key = videoMetaCacheKey(id);
    try {
      await deps.kv.delete(key);
      return ok(undefined);
    } catch (error) {
      const appError = toAppError(error, 'storage');
      logger?.warn('video meta cache delete failed', { key }, appError);
      return err(appError);
    }
  };

  return { load, save, remove };
}
