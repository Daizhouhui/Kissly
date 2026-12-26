export type {
  CaptionCacheKv,
  Cue,
  CueSearchMatch,
  CueTimingPrecision,
  CueToken,
  CueWindow,
  SubtitleExportFormat,
  SubtitleExportMode,
  SubtitleFileHandle,
  SubtitleFileSystem,
  SubtitleStore,
  SubtitleStoreHandle,
} from './types';

export {
  findCueIndexAt,
  computeActiveCueIndex,
  lowerBoundStart,
  upperBoundStart,
} from './cueIndex';

export {
  MAX_WINDOW_CUES,
  WINDOW_BEFORE_SECONDS,
  WINDOW_AFTER_SECONDS,
  WINDOW_CUES_BEFORE_ANCHOR,
  computeWindowBounds,
  type WindowBounds,
} from './window';

export {
  normalizeSearchQuery,
  makeSnippet,
  matchCue,
  searchCues,
  SEARCH_DEFAULT_LIMIT,
} from './search';

export {
  formatSrtTime,
  formatVttTime,
  cueExportLines,
  toSrt,
  toVtt,
  buildSubtitleExport,
  sanitizeFilename,
  subtitleExportFilename,
  countExportableCues,
} from './export';

export { encodeUtf8, decodeUtf8, MemorySubtitleFileSystem } from './fileSystem';

export {
  SubtitleDiskStore,
  createSubtitleStore,
  defaultSubtitleFileKey,
  type CueIndexEntry,
  type SubtitleStoreOptions,
} from './store';

export {
  SubtitleCache,
  cacheSubtitleFileKey,
  SUBTITLE_CACHE_TTL_MS,
  SUBTITLE_CACHE_PREFIX,
  type SubtitleCacheMeta,
  type SubtitleCacheOptions,
  type LoadedSubtitleCache,
} from './cache';
