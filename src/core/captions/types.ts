import type { KeyValueStore } from '../foundation/kv';
import type { CueTimingPrecision, CueToken, RawCue } from '../youtube/types';

export type { CueTimingPrecision, CueToken };

/** A caption cue with optional translation and speech bounds for learning UI. */
export type Cue = RawCue & {
  translation?: string;
  speechStart?: number;
  speechEnd?: number;
};

export type CueWindow = {
  /** Index of the first cue in the window (inclusive). */
  startIndex: number;
  /** Index of the last cue in the window (inclusive). */
  endIndex: number;
  /** Index of the active cue in the full cue list. */
  anchorIndex: number;
  cues: Cue[];
};

export type CueSearchMatch = {
  index: number;
  cue: Cue;
  field: 'original' | 'translation' | 'both';
  snippet: string;
};

export type SubtitleExportMode = 'original' | 'translation' | 'bilingual';
export type SubtitleExportFormat = 'srt' | 'vtt';

export interface SubtitleStore {
  open(videoId: string, cues: RawCue[]): Promise<void>;
  windowAt(timeSec: number): Promise<Cue[]>;
  close(): Promise<void>;
}

export interface SubtitleStoreHandle extends SubtitleStore {
  readonly videoId: string | null;
  readonly size: number;
  readonly fileKey: string | null;
  readWindow(timeSec: number): Promise<CueWindow | null>;
  readRange(startIndex: number, count: number): Promise<Cue[]>;
  iterate(): AsyncIterable<Cue>;
  search(query: string, limit?: number): Promise<CueSearchMatch[]>;
  exportSubtitles(format: SubtitleExportFormat, mode: SubtitleExportMode): Promise<string>;
}

export interface SubtitleFileHandle {
  append(bytes: Uint8Array): Promise<void>;
  readRange(offset: number, length: number): Promise<Uint8Array>;
  size(): Promise<number>;
  close(): Promise<void>;
}

export interface SubtitleFileSystem {
  create(key: string): Promise<SubtitleFileHandle>;
  open(key: string): Promise<SubtitleFileHandle | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  /**
   * Atomically move `sourceKey` onto `targetKey`, replacing any existing
   * target. Optional: file systems without atomic rename fall back to the
   * legacy delete+create write path.
   */
  replace?(sourceKey: string, targetKey: string): Promise<void>;
}

export type CaptionCacheKv = KeyValueStore;
