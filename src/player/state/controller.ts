import type {
  CueSearchMatch,
  CueWindow,
  SubtitleExportFormat,
  SubtitleExportMode,
  SubtitleFileSystem,
} from '../../core/captions';
import {
  createLogger,
  systemClock,
  type Clock,
  type KeyValueStore,
  type Logger,
  type TimerHandle,
} from '../../core/foundation';
import type { Settings } from '../../core/settings';
import type { TranslationService } from '../../core/translate/translation';
import {
  CAPTION_LOAD_TIMEOUT_MS,
  LOAD_TIMEOUT_MS,
  WATCH_ALLOWED_HOSTS,
  WATCH_CSS,
} from '../bridge/constants';
import { allowedWatchHost, watchUrlFor } from '../bridge/navigation';
import { decodeBridgeEvent } from '../bridge/protocol';
import {
  BRIDGE_PROTOCOL_VERSION,
  type BridgeEvent,
  type BridgeInit,
  type QualityPref,
} from '../bridge/types';
import { playerT } from '../i18n';
import { parseBridgeCues } from './captionPayload';
import {
  createCaptionCoordinator,
  type CaptionCoordinator,
  type RemoteCaptionResult,
} from './captions';
import {
  createBufferStore,
  createPlaybackClock,
  type BufferStore,
  type PlaybackClockStore,
} from './clock';
import { resolveCueEnded } from './cueEnded';
import { createCueFavoriteCache } from './cueFavoriteCache';
import { executeEffect, type EffectHost } from './effects';
import { createProgressPersister, type ProgressPersister } from './history';
import type { BridgeSender, PlayerPlatform } from './platform';
import { createInitialState, playerReducer } from './reducer';
import { createPlayerSettingsStore, type PlayerSettingsStore } from './settings';
import type { Effect, PlayerEvent, PlayerState, TimerId, UserAction } from './types';
import { createVocabularyStore, type VocabularyStore } from './vocabulary';
import { perfMark } from './perfMarks';
import { createWordActions, type WordActions } from './wordActions';

export type BridgeCaptionRequest = {
  lang: string;
  tracks: { baseUrl: string; languageCode?: string; name?: string }[];
  videoId: string;
};

export type PlayerControllerDeps = {
  videoId: string;
  title: string;
  author: string;
  startAt: number;
  window: { width: number; height: number };
  qualityPref: QualityPref;
  settingsStore?: PlayerSettingsStore;
  kv: KeyValueStore;
  files: SubtitleFileSystem;
  translation: TranslationService;
  platform: PlayerPlatform;
  loadRemote: (
    request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
  ) => Promise<RemoteCaptionResult>;
  clock?: Clock;
  logger?: Logger;
  initialSettings?: Settings;
};

export type PlayerController = {
  getState(): PlayerState;
  subscribe(listener: () => void): () => void;
  getClock(): PlaybackClockStore;
  getBuffer(): BufferStore;
  dispatch(event: PlayerEvent): void;
  act(action: UserAction): void;
  start(): Promise<void>;
  dispose(): void;
  leave(): void;
  setBridge(sender: BridgeSender | null): void;
  handleBridgeMessage(raw: string, url: string): void;
  handleWebViewError(description: string): void;
  handleWebViewTerminated(reason: 'content-process' | 'render-process'): void;
  handleLoadStart(): void;
  handleLoadEnd(): void;
  handleAppStateChanged(active: boolean): void;
  handleWindowResized(width: number, height: number): void;
  getBridgeInit(): BridgeInit;
  getReloadUri(): string;
  readWindow(): CueWindow | null;
  searchCaptions(query: string, limit?: number): Promise<CueSearchMatch[]>;
  exportSubtitles(format: SubtitleExportFormat, mode: SubtitleExportMode): Promise<string>;
  shareSubtitles(format: SubtitleExportFormat, mode: SubtitleExportMode): Promise<boolean>;
  getCaptions(): CaptionCoordinator;
  getVocabulary(): VocabularyStore;
  lookupWord: WordActions['lookupWord'];
  toggleVocabularyWord: WordActions['toggleVocabularyWord'];
  setOnReload(callback: ((uri: string) => void) | null): void;
  setOnClearPreview(callback: (() => void) | null): void;
  setOnCancelDrag(callback: (() => void) | null): void;
};

type PendingCaptionRequest = {
  videoId: string;
  resolve: (result: RemoteCaptionResult) => void;
  timer: TimerHandle;
};

export function createPlayerController(deps: PlayerControllerDeps): PlayerController {
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger ?? createLogger({ scope: 'player' });
  const settingsStore =
    deps.settingsStore ??
    createPlayerSettingsStore({ kv: deps.kv, logger, initial: deps.initialSettings });
  const listeners = new Set<() => void>();
  const clockStore = createPlaybackClock(deps.startAt);
  const bufferStore = createBufferStore();
  const vocabularyStore = createVocabularyStore();
  const timers = new Map<TimerId, TimerHandle>();
  let state = createInitialState({
    videoId: deps.videoId,
    title: deps.title,
    author: deps.author,
    startAt: deps.startAt,
    settings: settingsStore.get(),
    qualityPref: deps.qualityPref,
    window: deps.window,
  });
  let bridge: BridgeSender | null = null;
  let disposed = false;
  let started = false;
  let startSeekApplied = false;
  let reloadUri = watchUrlFor(deps.videoId);
  let pendingCaption: PendingCaptionRequest | null = null;
  let unsubscribeSettings: (() => void) | null = null;
  let onReload: ((uri: string) => void) | null = null;
  let onClearPreview: (() => void) | null = null;
  let onCancelDrag: (() => void) | null = null;
  const warnedKinds = new Map<string, number>();
  const cueFavoriteCache = createCueFavoriteCache();
  const sessionStartedAt = Date.now();
  let firstFrameMarked = false;
  let firstSubtitleMarked = false;

  const persister: ProgressPersister = createProgressPersister({
    clock,
    writer: deps.platform,
    videoId: deps.videoId,
    title: deps.title,
    author: deps.author,
    startAt: deps.startAt,
  });

  const notify = () => {
    listeners.forEach((listener) => listener());
  };

  const clearTimer = (id: TimerId) => {
    const handle = timers.get(id);
    if (handle === undefined) return;
    timers.delete(id);
    clock.clearTimeout(handle);
  };

  const armTimer = (id: TimerId, ms: number) => {
    clearTimer(id);
    const handle = clock.setTimeout(() => {
      timers.delete(id);
      dispatch({ type: 'timer', id, now: clock.now() });
    }, ms);
    timers.set(id, handle);
  };

  const settleCaptionRequest = (result: RemoteCaptionResult) => {
    const pending = pendingCaption;
    if (!pending) return;
    pendingCaption = null;
    clock.clearTimeout(pending.timer);
    pending.resolve(result);
  };

  const requestBridgeCaptions = (input: BridgeCaptionRequest): Promise<RemoteCaptionResult> => {
    if (!bridge) return Promise.resolve({ ok: false, reason: 'unknown' });
    settleCaptionRequest({ ok: false, reason: 'unknown' });
    return new Promise<RemoteCaptionResult>((resolve) => {
      const timer = clock.setTimeout(() => {
        if (pendingCaption?.timer !== timer) return;
        pendingCaption = null;
        resolve({ ok: false, reason: 'timeout' });
      }, CAPTION_LOAD_TIMEOUT_MS);
      pendingCaption = { videoId: input.videoId, resolve, timer };
      bridge?.send({
        v: 1,
        cmd: 'captions',
        lang: input.lang,
        tracks: input.tracks,
        videoId: input.videoId,
      });
    });
  };

  const refreshCueFavorite = async (index: number) => {
    const cue = captions.cueAt(index);
    if (!cue) return;
    const cached = cueFavoriteCache.get(cue.start);
    if (cached !== undefined) {
      if (!disposed && state.cueFavorite !== cached) {
        dispatch({ type: 'cueFavoriteChanged', active: cached });
      }
      return;
    }
    try {
      const active = await deps.platform.isCueFavorite(deps.videoId, cue.start);
      if (disposed) return;
      cueFavoriteCache.set(cue.start, active);
      if (state.cueFavorite !== active) dispatch({ type: 'cueFavoriteChanged', active });
    } catch (error) {
      logger.warn('cue favorite lookup failed', { index }, error);
    }
  };

  const captions = createCaptionCoordinator({
    videoId: deps.videoId,
    title: deps.title,
    files: deps.files,
    kv: deps.kv,
    translation: deps.translation,
    getSettings: () => settingsStore.get(),
    loadRemote: () => deps.loadRemote(requestBridgeCaptions),
    confirmPaidFallback: (provider) =>
      deps.platform.confirmPaidFallback(deps.translation.providerDisplayName(provider)),
    clock,
    logger,
    events: {
      onCaptions: (event) => {
        dispatch({ type: 'captions', event });
        if (event.type === 'activeCue' && event.index >= 0) {
          void refreshCueFavorite(event.index);
        }
      },
      onTranslationProgress: (progress) => {
        dispatch({ type: 'translationProgress', ...progress });
      },
      onTranslationError: (scope, reason) => {
        dispatch({ type: 'translationError', scope, reason });
      },
      onTranslationFallback: (notice) => {
        dispatch({ type: 'translationFallback', ...notice });
      },
    },
  });

  const maybeSeekStart = () => {
    if (startSeekApplied) return;
    if (state.startAt <= 0) return;
    if (clockStore.get() >= state.startAt - 1) {
      startSeekApplied = true;
      return;
    }
    startSeekApplied = true;
    bridge?.send({ v: 1, cmd: 'seek', toSec: state.startAt });
  };

  const host: EffectHost = {
    getState: () => state,
    dispatch: (event) => dispatch(event),
    getBridge: () => bridge,
    getCaptions: () => captions,
    getPersister: () => persister,
    getClockStore: () => clockStore,
    getBufferStore: () => bufferStore,
    getSettingsStore: () => settingsStore,
    getPlatform: () => deps.platform,
    getClock: () => clock,
    getLogger: () => logger,
    getKv: () => deps.kv,
    armTimer,
    clearTimer,
    setReloadUri(uri) {
      reloadUri = uri;
    },
    notifyReload(uri) {
      onReload?.(uri);
    },
    clearPreview() {
      onClearPreview?.();
    },
    cancelDrag() {
      onCancelDrag?.();
    },
    leave() {
      leave();
    },
    maybeSeekStart,
    noteCueFavorite(cueStart, active) {
      cueFavoriteCache.set(cueStart, active);
    },
  };

  const dispatch = (event: PlayerEvent): void => {
    if (disposed) return;
    const [next, effects] = playerReducer(state, event);
    if (next !== state) {
      state = next;
      notify();
    }
    if (!firstFrameMarked && next.ready) {
      firstFrameMarked = true;
      perfMark('player-first-frame', { ms: Date.now() - sessionStartedAt });
    }
    if (!firstSubtitleMarked && next.activeCueIndex >= 0) {
      firstSubtitleMarked = true;
      perfMark('player-first-subtitle', { ms: Date.now() - sessionStartedAt });
    }
    for (const effect of effects) {
      if (disposed) return;
      executeEffect(effect as Effect, host);
    }
  };

  const wordActions = createWordActions({
    platform: deps.platform,
    vocabularyStore,
    dispatch,
    isDisposed: () => disposed,
    logger,
  });

  const handleCaptionEvent = (
    event: Extract<BridgeEvent, { kind: 'caption-payload' | 'caption-error' }>,
  ) => {
    const pending = pendingCaption;
    if (!pending) return;
    if (event.kind === 'caption-error') {
      settleCaptionRequest({ ok: false, reason: 'unknown' });
      return;
    }
    if (event.videoId && pending.videoId && event.videoId !== pending.videoId) return;
    const cues = parseBridgeCues(event);
    if (!cues.length) {
      settleCaptionRequest({ ok: false, reason: 'no-captions' });
      return;
    }
    settleCaptionRequest({
      ok: true,
      cues,
      trackKey: `${event.lang ?? 'en'}:${event.source}`,
      origin: 'browser',
    });
  };

  const handleTick = (event: Extract<BridgeEvent, { kind: 'tick' }>) => {
    if (event.adPlaying) {
      bufferStore.reset();
      dispatch({ type: 'bridge', event, now: clock.now() });
      return;
    }
    clockStore.set(event.timeSec);
    bufferStore.set({
      bufferedStart: event.bufferedStart,
      bufferedEnd: event.bufferedEnd,
      duration: event.durationSec,
    });
    dispatch({ type: 'bridge', event, now: clock.now() });
    void captions
      .syncToTime(event.timeSec)
      .catch((error: unknown) => logger.warn('caption window sync failed', undefined, error));
  };

  const handleCueEnded = async (event: Extract<BridgeEvent, { kind: 'cue-ended' }>) => {
    const anchor = captions.getActiveIndex();
    const resolved = await resolveCueEnded(captions, anchor, logger);
    if (disposed) return;
    dispatch({
      type: 'bridge',
      event,
      now: clock.now(),
      cueRange: resolved.cueRange,
      nextCueRange: resolved.nextCueRange,
      nextCueIndex: resolved.nextCueIndex,
    });
  };

  const handleBridgeMessage = (raw: string, url: string): void => {
    if (disposed) return;
    if (!allowedWatchHost(url)) {
      logger.warn('bridge message from disallowed host', { url });
      return;
    }
    const decoded = decodeBridgeEvent(raw);
    if (!decoded.ok) {
      const now = clock.now();
      const code = decoded.error.code ?? 'unknown';
      const last = warnedKinds.get(code) ?? 0;
      if (now - last > 10000) {
        warnedKinds.set(code, now);
        logger.warn('bridge message rejected', { code });
      }
      return;
    }
    const event = decoded.value;
    if (event.kind === 'caption-payload' || event.kind === 'caption-error') {
      handleCaptionEvent(event);
      return;
    }
    if (event.kind === 'tick') {
      handleTick(event);
      return;
    }
    if (event.kind === 'cue-ended') {
      void handleCueEnded(event);
      return;
    }
    if (event.kind === 'ready') startSeekApplied = false;
    dispatch({ type: 'bridge', event, now: clock.now() });
  };

  const leave = (): void => {
    if (disposed) return;
    persister.flush();
    dispose();
    void deps.platform.lockOrientation('portrait').catch((error: unknown) => {
      logger.warn('orientation restore failed', undefined, error);
    });
    void deps.platform.setSystemBarsHidden(false).catch((error: unknown) => {
      logger.warn('system bars restore failed', undefined, error);
    });
    void deps.platform.setKeepAwake(false).catch((error: unknown) => {
      logger.warn('keep awake restore failed', undefined, error);
    });
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    timers.forEach((handle) => clock.clearTimeout(handle));
    timers.clear();
    unsubscribeSettings?.();
    unsubscribeSettings = null;
    settleCaptionRequest({ ok: false, reason: 'unknown' });
    persister.reset();
    void captions.dispose();
    bridge = null;
    listeners.clear();
    cueFavoriteCache.clear();
    onReload = null;
    onClearPreview = null;
    onCancelDrag = null;
  };

  const start = async (): Promise<void> => {
    if (started || disposed) return;
    started = true;
    unsubscribeSettings = settingsStore.subscribe((settings) => {
      dispatch({ type: 'settingsChanged', settings, now: clock.now() });
    });
    const loaded = await settingsStore.load();
    if (disposed) return;
    dispatch({ type: 'settingsChanged', settings: loaded, now: clock.now() });
    armTimer('loadTimeout', LOAD_TIMEOUT_MS);
    void captions.load(false);
    try {
      const resumeAt = await deps.platform.loadResumeAt(deps.videoId);
      if (!disposed && resumeAt > 0) dispatch({ type: 'historyLoaded', resumeAt });
    } catch (error) {
      logger.warn('resume lookup failed', undefined, error);
    }
    try {
      const favorite = await deps.platform.isFavorite(deps.videoId);
      if (!disposed) dispatch({ type: 'favoriteChanged', favorite });
    } catch (error) {
      logger.warn('favorite lookup failed', undefined, error);
    }
    try {
      const words = await deps.platform.loadVocabularyWords();
      if (!disposed) vocabularyStore.set(words);
    } catch (error) {
      logger.warn('vocabulary lookup failed', undefined, error);
    }
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getClock: () => clockStore,
    getBuffer: () => bufferStore,
    dispatch,
    act(action) {
      dispatch({ type: 'user', action, now: clock.now() });
    },
    start,
    dispose,
    leave,
    setBridge(sender) {
      bridge = sender;
    },
    handleBridgeMessage,
    handleWebViewError(description) {
      logger.warn('webview error', { description });
      dispatch({
        type: 'bridge',
        event: { v: 1, kind: 'problem', reason: 'bridge', text: description },
        now: clock.now(),
      });
    },
    handleWebViewTerminated(reason) {
      logger.warn('webview terminated', { reason, videoId: state.videoId });
      dispatch({
        type: 'webviewTerminated',
        now: clock.now(),
        reason,
        timeSec: clockStore.get(),
        playing: state.playing,
      });
    },
    handleLoadStart() {
      logger.debug('webview load start', { videoId: state.videoId });
    },
    handleLoadEnd() {
      logger.debug('webview load end', { videoId: state.videoId });
    },
    handleAppStateChanged(active) {
      dispatch({ type: 'appStateChanged', active });
    },
    handleWindowResized(width, height) {
      dispatch({ type: 'windowResized', width, height });
    },
    getBridgeInit(): BridgeInit {
      const recovery = state.reloadTarget != null;
      return {
        v: BRIDGE_PROTOCOL_VERSION,
        startAt: recovery ? (state.reloadTarget ?? state.startAt) : state.startAt,
        startPaused: recovery ? state.reloadPaused : false,
        startPreset: recovery,
        qualityPref: state.quality.globalPref,
        gesturesEnabled: false,
        watchCss: WATCH_CSS,
        hostAllowlist: WATCH_ALLOWED_HOSTS,
      };
    },
    getReloadUri: () => reloadUri,
    readWindow: () => captions.getWindow(),
    searchCaptions: (query, limit) => captions.search(query, limit),
    exportSubtitles: (format, mode) => captions.exportSubtitles(format, mode),
    async shareSubtitles(format, mode) {
      try {
        const content = await captions.exportSubtitles(format, mode);
        if (disposed || !content.trim()) return false;
        const safeTitle = (state.title || state.videoId)
          .replace(/[\\/:*?"<>|]+/g, '_')
          .slice(0, 60);
        const filename = `${safeTitle || 'subtitle'}.${format}`;
        return await deps.platform.shareTextFile({
          filename,
          content,
          mimeType: format === 'srt' ? 'text/plain' : 'text/vtt',
          dialogTitle: playerT('more.exportCaptions'),
          uti: 'public.plain-text',
        });
      } catch (error) {
        logger.warn('subtitle export failed', { format, mode }, error);
        return false;
      }
    },
    getCaptions: () => captions,
    getVocabulary: () => vocabularyStore,
    lookupWord: wordActions.lookupWord,
    toggleVocabularyWord: wordActions.toggleVocabularyWord,
    setOnReload(callback) {
      onReload = callback;
    },
    setOnClearPreview(callback) {
      onClearPreview = callback;
    },
    setOnCancelDrag(callback) {
      onCancelDrag = callback;
    },
  };
}
