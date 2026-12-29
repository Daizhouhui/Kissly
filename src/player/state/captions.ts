import {
  computeActiveCueIndex,
  createSubtitleStore,
  SubtitleCache,
  type Cue,
  type CueSearchMatch,
  type CueWindow,
  type SubtitleExportFormat,
  type SubtitleExportMode,
  type SubtitleFileSystem,
  type SubtitleStoreHandle,
} from '../../core/captions';
import type { Clock, KeyValueStore, Logger } from '../../core/foundation';
import type { ProviderId, Settings } from '../../core/settings';
import type { TranslationService } from '../../core/translate/translation';
import type { PlaybackState, SubtitleProgress } from '../../core/translate/session/index';
import type { Cue as TranslateCue } from '../../core/translate/types';
import type { RawCue } from '../../core/youtube';
import type { CueRange, CaptionLoadFailure, CaptionsEvent } from './types';
import { precisionRangeForCue } from './precision';

export type RemoteCaptionResult =
  | { ok: true; cues: RawCue[]; trackKey: string; origin: 'browser' | 'provider' }
  | { ok: false; reason: CaptionLoadFailure; code?: string };

export type TranslationProgressSummary = {
  pending: number;
  translated: number;
  total: number;
};

export type CaptionCoordinatorEvents = {
  onCaptions: (event: CaptionsEvent) => void;
  onTranslationProgress: (progress: TranslationProgressSummary) => void;
  onTranslationError: (scope: 'window' | 'auto-fill', reason: string) => void;
  onTranslationFallback: (notice: {
    from: string;
    to: string;
    reason: 'cooling' | 'unavailable';
  }) => void;
};

export type CaptionCoordinatorDeps = {
  videoId: string;
  title: string;
  files: SubtitleFileSystem;
  kv: KeyValueStore;
  translation: TranslationService;
  getSettings: () => Settings;
  loadRemote: () => Promise<RemoteCaptionResult>;
  events: CaptionCoordinatorEvents;
  confirmPaidFallback?: (provider: ProviderId) => Promise<boolean>;
  clock?: Clock;
  logger?: Logger;
};

export type CaptionCoordinator = {
  load(force: boolean): Promise<void>;
  startTranslation(): void;
  stopTranslation(): Promise<void>;
  setAnchor(timeSec: number): void;
  setPlaybackState(state: PlaybackState): void;
  syncToTime(timeSec: number): Promise<CueWindow | null>;
  readWindow(timeSec: number): Promise<CueWindow | null>;
  readRange(startIndex: number, count: number): Promise<Cue[]>;
  search(query: string, limit?: number): Promise<CueSearchMatch[]>;
  exportSubtitles(format: SubtitleExportFormat, mode: SubtitleExportMode): Promise<string>;
  iterate(): AsyncIterable<Cue>;
  getStore(): SubtitleStoreHandle;
  getWindow(): CueWindow | null;
  getActiveIndex(): number;
  cueAt(index: number): Cue | null;
  cueRangeAt(index: number): CueRange | null;
  nextCueRange(index: number): Promise<{ index: number; range: CueRange } | null>;
  dispose(): Promise<void>;
};

function hasWordTimingIn(cues: readonly RawCue[]): boolean {
  return cues.some((cue) => Array.isArray(cue.tokens) && cue.tokens.length > 0);
}

/**
 * Owns caption loading, the disk-resident subtitle store (T2) and the
 * translation session (T3). The player state only ever sees the ≤128-cue
 * playback window and discrete caption events; the full cue list is streamed
 * from the store into the translation session and never retained here.
 */
export function createCaptionCoordinator(deps: CaptionCoordinatorDeps): CaptionCoordinator {
  const { videoId, title, files, kv, translation, getSettings, loadRemote, events, logger } = deps;
  const cache = new SubtitleCache({ kv, files, clock: deps.clock });
  let store: SubtitleStoreHandle = createSubtitleStore({ files });
  let activeWindow: CueWindow | null = null;
  let activeIndex = -1;
  let lastTimeSec = 0;
  let wordTiming = false;
  let generation = 0;
  let windowSeq = 0;
  let loading = false;
  let session: ReturnType<TranslationService['translateCues']> | null = null;
  let translationCues: TranslateCue[] | null = null;
  let playbackState: PlaybackState = {
    playing: false,
    foreground: true,
    ad: false,
    seeking: false,
  };
  let disposed = false;

  const overlay = (window: CueWindow): CueWindow => {
    const translated = translationCues;
    if (!translated) return window;
    let changed = false;
    const cues = window.cues.map((cue, offset) => {
      const value = translated[window.startIndex + offset]?.translation;
      if (!value || value === cue.translation) return cue;
      changed = true;
      return { ...cue, translation: value };
    });
    return changed ? { ...window, cues } : window;
  };

  const emitActive = (index: number) => {
    if (index === activeIndex) return;
    activeIndex = index;
    events.onCaptions({ type: 'activeCue', index });
  };

  const emitWindow = () => {
    events.onCaptions({
      type: 'window',
      cueCount: store.size,
      hasWordTiming: wordTiming,
    });
  };

  const handleProgress = (progress: SubtitleProgress) => {
    if (disposed) return;
    translationCues = progress.cues;
    const pending = progress.pending ? Math.max(1, progress.total - progress.translated) : 0;
    events.onTranslationProgress({
      pending,
      translated: progress.translated,
      total: progress.total,
    });
    emitWindow();
    const fallback = translation.consumeFallbackNotice();
    if (fallback) {
      events.onTranslationFallback({
        from: translation.providerDisplayName(fallback.from),
        to: translation.providerDisplayName(fallback.to),
        reason: fallback.reason === 'cooling' ? 'cooling' : 'unavailable',
      });
    }
  };

  const load = async (force: boolean): Promise<void> => {
    if (disposed) return;
    if (loading && !force) return;
    const current = ++generation;
    loading = true;
    const settings = getSettings();
    const lang = settings.learningLang || 'en';
    try {
      if (force) await stopTranslation();
      events.onCaptions({ type: 'loadStart', source: 'cache' });
      const cached = await cache.load(videoId, lang);
      if (current !== generation) return;
      if (cached) {
        await store.close();
        store = cached.store;
        activeWindow = null;
        activeIndex = -1;
        wordTiming = false;
        events.onCaptions({
          type: 'ready',
          trackKey: cached.meta.trackKey,
          origin: 'cached',
          cueCount: store.size,
          hasWordTiming: false,
        });
        return;
      }
      events.onCaptions({ type: 'loadStart', source: 'remote' });
      const remote = await loadRemote();
      if (current !== generation) return;
      if (!remote.ok) {
        events.onCaptions({
          type: 'error',
          reason: remote.reason,
          ...(remote.code ? { code: remote.code } : {}),
        });
        return;
      }
      if (!remote.cues.length) {
        events.onCaptions({ type: 'error', reason: 'no-captions' });
        return;
      }
      try {
        await store.open(videoId, remote.cues);
      } catch (error) {
        logger?.warn('subtitle store open failed', { videoId }, error);
        events.onCaptions({ type: 'error', reason: 'parse' });
        return;
      }
      wordTiming = hasWordTimingIn(remote.cues);
      activeWindow = null;
      activeIndex = -1;
      try {
        await cache.save(videoId, lang, remote.cues, remote.trackKey);
      } catch (error) {
        logger?.warn('subtitle cache save failed', { videoId }, error);
      }
      if (current !== generation) return;
      events.onCaptions({
        type: 'ready',
        trackKey: remote.trackKey,
        origin: remote.origin,
        cueCount: store.size,
        hasWordTiming: wordTiming,
      });
    } finally {
      if (current === generation) loading = false;
    }
  };

  const startTranslation = (): void => {
    if (disposed || session || !store.size) return;
    const settings = getSettings();
    const trackKey = store.fileKey ?? `${videoId}:${settings.learningLang || 'en'}`;
    void (async () => {
      const cues: Cue[] = [];
      for await (const cue of store.iterate()) cues.push(cue);
      if (disposed || session || !cues.length) return;
      const created = translation.translateCues({
        videoId,
        cues,
        trackKey,
        contextTitle: title,
        from: settings.sourceLang,
        to: settings.targetLang,
        initialAnchorTime: lastTimeSec,
        onProgress: handleProgress,
        onError: (error, scope) => {
          if (disposed) return;
          events.onTranslationError(scope, error.code || 'unknown');
        },
        confirmPaidFallback: deps.confirmPaidFallback,
      });
      session = created;
      created.setPlaybackState(playbackState);
      created.start();
    })();
  };

  const stopTranslation = async (): Promise<void> => {
    const current = session;
    session = null;
    translationCues = null;
    if (current) await current.stop();
  };

  const syncToTime = async (timeSec: number): Promise<CueWindow | null> => {
    if (disposed || !store.size) return null;
    lastTimeSec = Number.isFinite(timeSec) ? timeSec : 0;
    const window = activeWindow;
    if (window && window.cues.length) {
      const first = window.cues[0];
      const last = window.cues[window.cues.length - 1];
      if (lastTimeSec >= first.start - 2 && lastTimeSec <= last.end + 2) {
        const local = computeActiveCueIndex(window.cues, lastTimeSec);
        if (local >= 0) emitActive(window.startIndex + local);
        return window;
      }
    }
    const reqSeq = ++windowSeq;
    const next = await store.readWindow(lastTimeSec);
    if (!next || reqSeq !== windowSeq) return null;
    activeWindow = overlay(next);
    emitWindow();
    emitActive(next.anchorIndex);
    return activeWindow;
  };

  const readWindow = async (timeSec: number): Promise<CueWindow | null> => {
    if (disposed || !store.size) return null;
    const reqSeq = ++windowSeq;
    const next = await store.readWindow(timeSec);
    if (!next || reqSeq !== windowSeq) return null;
    activeWindow = overlay(next);
    return activeWindow;
  };

  return {
    load,
    startTranslation,
    stopTranslation,
    setAnchor(timeSec) {
      session?.setAnchor(timeSec);
    },
    setPlaybackState(state) {
      playbackState = state;
      session?.setPlaybackState(state);
    },
    syncToTime,
    readWindow,
    async readRange(startIndex, count) {
      if (disposed) return [];
      const reqSeq = ++windowSeq;
      const range = await store.readRange(startIndex, count);
      if (disposed || reqSeq !== windowSeq) return [];
      return range;
    },
    search(query, limit) {
      if (disposed) return Promise.resolve([]);
      return store.search(query, limit);
    },
    exportSubtitles(format, mode) {
      if (disposed) return Promise.resolve('');
      return store.exportSubtitles(format, mode);
    },
    iterate() {
      return store.iterate();
    },
    getStore() {
      return store;
    },
    getWindow() {
      return activeWindow;
    },
    getActiveIndex() {
      return activeIndex;
    },
    cueAt(index) {
      const window = activeWindow;
      if (!window || index < window.startIndex || index > window.endIndex) return null;
      return window.cues[index - window.startIndex] ?? null;
    },
    cueRangeAt(index) {
      const window = activeWindow;
      if (!window || index < window.startIndex || index > window.endIndex) return null;
      const cue = window.cues[index - window.startIndex];
      if (!cue) return null;
      return { start: cue.start, end: cue.end };
    },
    async nextCueRange(index) {
      if (disposed) return null;
      const anchor = activeIndex;
      const next = index + 1;
      if (next < 0 || next >= store.size) return null;
      const window = activeWindow;
      let cue: Cue | undefined;
      let following: Cue | undefined;
      if (window && next >= window.startIndex && next <= window.endIndex) {
        const offset = next - window.startIndex;
        cue = window.cues[offset];
        following = window.cues[offset + 1];
      } else {
        const range = await store.readRange(next, 2);
        // Active cue may have moved while awaiting; discard a stale lookup.
        if (disposed || anchor !== activeIndex) return null;
        cue = range[0];
        following = range[1];
      }
      if (!cue) return null;
      const range = precisionRangeForCue(cue, following);
      if (!range) return null;
      return { index: next, range };
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      generation += 1;
      windowSeq += 1;
      await stopTranslation();
      await store.close();
      activeWindow = null;
      activeIndex = -1;
    },
  };
}
