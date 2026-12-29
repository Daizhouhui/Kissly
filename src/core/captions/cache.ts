import { systemClock, type Clock } from '../foundation/clock';
import type { KeyValueStore } from '../foundation/kv';
import type { RawCue } from '../youtube/types';
import { isRecord } from '../youtube/guards';
import { createSubtitleStore, type SubtitleDiskStore } from './store';
import type { SubtitleFileSystem } from './types';

/** Legacy caption cache TTL: one month so reopening a video is instant. */
export const SUBTITLE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SUBTITLE_CACHE_PREFIX = 'subtitle-cache:v1:';

export type SubtitleCacheMeta = {
  videoId: string;
  languageCode: string;
  trackKey: string;
  count: number;
  createdAt: number;
  fileKey: string;
};

export type SubtitleCacheOptions = {
  kv: KeyValueStore;
  files: SubtitleFileSystem;
  clock?: Clock;
  ttlMs?: number;
};

export type LoadedSubtitleCache = {
  meta: SubtitleCacheMeta;
  store: SubtitleDiskStore;
};

function cacheMetaKey(videoId: string, languageCode: string): string {
  return `${SUBTITLE_CACHE_PREFIX}${encodeURIComponent(videoId)}:${encodeURIComponent(languageCode)}`;
}

export function cacheSubtitleFileKey(videoId: string, languageCode: string): string {
  return `cache/${encodeURIComponent(languageCode)}/${encodeURIComponent(videoId)}.ndjson`;
}

function parseMeta(value: unknown): SubtitleCacheMeta | null {
  if (!isRecord(value)) return null;
  const { videoId, languageCode, trackKey, count, createdAt, fileKey } = value;
  if (
    typeof videoId !== 'string' ||
    typeof languageCode !== 'string' ||
    typeof trackKey !== 'string' ||
    typeof count !== 'number' ||
    typeof createdAt !== 'number' ||
    typeof fileKey !== 'string' ||
    !fileKey
  ) {
    return null;
  }
  return { videoId, languageCode, trackKey, count, createdAt, fileKey };
}

/**
 * Durable caption cache: subtitle bodies live in the subtitle file system,
 * metadata (track key, file key, TTL) in the injected key-value store.
 */
export class SubtitleCache {
  private readonly kv: KeyValueStore;
  private readonly files: SubtitleFileSystem;
  private readonly clock: Clock;
  private readonly ttlMs: number;
  private lastCleanupError: unknown = null;

  constructor(options: SubtitleCacheOptions) {
    this.kv = options.kv;
    this.files = options.files;
    this.clock = options.clock ?? systemClock;
    this.ttlMs = options.ttlMs ?? SUBTITLE_CACHE_TTL_MS;
  }

  async save(
    videoId: string,
    languageCode: string,
    cues: RawCue[],
    trackKey: string,
  ): Promise<void> {
    if (!cues.length || !trackKey) return;
    const fileKey = cacheSubtitleFileKey(videoId, languageCode);
    const store = createSubtitleStore({
      files: this.files,
      fileKeyFor: () => fileKey,
    });
    await store.open(videoId, cues);
    const count = store.size;
    await store.close();
    const meta: SubtitleCacheMeta = {
      videoId,
      languageCode,
      trackKey,
      count,
      createdAt: this.clock.now(),
      fileKey,
    };
    try {
      await this.kv.set(cacheMetaKey(videoId, languageCode), meta);
    } catch (error) {
      // The body file would be an orphan with no metadata entry; remove it so
      // later cleanup does not leak disk space.
      await this.files.delete(fileKey).catch(() => undefined);
      throw error;
    }
  }

  async load(videoId: string, languageCode: string): Promise<LoadedSubtitleCache | null> {
    const meta = parseMeta(await this.kv.get(cacheMetaKey(videoId, languageCode)));
    if (!meta) return null;
    if (this.clock.now() - meta.createdAt > this.ttlMs) {
      await this.remove(videoId, languageCode);
      return null;
    }
    const store = createSubtitleStore({
      files: this.files,
      fileKeyFor: () => meta.fileKey,
    });
    const reopened = await store.reopen(videoId, meta.fileKey);
    if (!reopened) {
      try {
        await this.kv.delete(cacheMetaKey(videoId, languageCode));
      } catch (error) {
        this.lastCleanupError = error;
      }
      return null;
    }
    return { meta, store };
  }

  async remove(videoId: string, languageCode: string): Promise<void> {
    const key = cacheMetaKey(videoId, languageCode);
    const meta = parseMeta(await this.kv.get(key));
    if (meta) {
      try {
        await this.files.delete(meta.fileKey);
      } catch (error) {
        this.lastCleanupError = error;
      }
    }
    try {
      await this.kv.delete(key);
    } catch (error) {
      this.lastCleanupError = error;
    }
  }

  lastCleanupFailure(): unknown {
    return this.lastCleanupError;
  }

  async clear(): Promise<void> {
    const keys = await this.kv.keys(SUBTITLE_CACHE_PREFIX);
    for (const key of keys) {
      const meta = parseMeta(await this.kv.get(key));
      if (meta) {
        try {
          await this.files.delete(meta.fileKey);
        } catch (error) {
          this.lastCleanupError = error;
        }
      }
      try {
        await this.kv.delete(key);
      } catch (error) {
        this.lastCleanupError = error;
      }
    }
  }
}
