import { playerT } from '../i18n';
import { pushNotice } from './reducerHelpers';
import type { Effect, PlayerEvent, PlayerState, ReduceResult } from './types';

type SystemEvent = Exclude<PlayerEvent, { type: 'bridge' } | { type: 'user' }>;

function reduceTimer(
  state: PlayerState,
  id: Extract<PlayerEvent, { type: 'timer' }>['id'],
  now: number,
  effects: Effect[],
): PlayerState {
  switch (id) {
    case 'loadTimeout':
      if (state.lifecycle.phase !== 'loading') return state;
      effects.push({ type: 'probeNetwork' });
      return {
        ...state,
        lifecycle: { phase: 'error', kind: 'probe', canRetry: true },
        problem: { kind: 'probe', retryable: true },
      };
    case 'enterFallback':
      if (state.fullscreen !== 'entering') return state;
      if (state.window.width > state.window.height) return state;
      effects.push(
        { type: 'orientationLock', orientation: 'portrait' },
        { type: 'systemBars', hidden: false },
      );
      return { ...state, fullscreen: 'portrait', orientationLocked: null, systemBarsHidden: false };
    case 'exitFallback':
      if (state.fullscreen !== 'exiting') return state;
      effects.push({ type: 'systemBars', hidden: false });
      return { ...state, fullscreen: 'portrait', orientationLocked: null, systemBarsHidden: false };
    case 'sleepTick': {
      const deadlineAt = state.sleepTimer.deadlineAt;
      if (deadlineAt == null) return state;
      if (now < deadlineAt) {
        effects.push({ type: 'armTimer', id: 'sleepTick', ms: 500 });
        return state;
      }
      effects.push(
        { type: 'send', command: { v: 1, cmd: 'pause' } },
        { type: 'clearSleep' },
        { type: 'clearTimer', id: 'sleepTick' },
      );
      return pushNotice(
        {
          ...state,
          sleepTimer: { preset: null, deadlineAt: null },
          playing: false,
          lifecycle: { phase: 'ready', paused: true },
        },
        effects,
        'info',
        'notices.sleepExpired',
      );
    }
    case 'controlsHide':
      return { ...state, controlsVisible: false };
    case 'seekSettle':
      if (state.seek !== 'committing') return state;
      effects.push({ type: 'clearPreview' });
      return { ...state, seek: 'idle', pendingSeekTarget: null };
    case 'audioTracks':
      effects.push({ type: 'send', command: { v: 1, cmd: 'audioTracks' } });
      return state;
    case 'precisionTick': {
      if (!state.precision) return state;
      effects.push({ type: 'armTimer', id: 'precisionTick', ms: 1000 });
      if (state.adPlaying) return state;
      return {
        ...state,
        precision: { ...state.precision, elapsedMs: state.precision.elapsedMs + 1000 },
      };
    }
    case 'precisionRepeat': {
      if (!state.precision?.range) return state;
      effects.push(
        { type: 'send', command: { v: 1, cmd: 'seek', toSec: state.precision.range.start + 0.01 } },
        { type: 'send', command: { v: 1, cmd: 'play' } },
        { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: state.precision.range.end } },
      );
      return state;
    }
    case 'notice':
      return state.notice ? { ...state, notice: null } : state;
    case 'readyReseek':
      return state;
  }
}

function reduceCaptions(
  state: PlayerState,
  event: Extract<PlayerEvent, { type: 'captions' }>['event'],
  effects: Effect[],
): PlayerState {
  switch (event.type) {
    case 'loadStart':
      return {
        ...state,
        captions: { phase: 'loading', source: event.source },
        captionIssue: null,
      };
    case 'ready':
      effects.push({ type: 'startTranslation' });
      return {
        ...state,
        captions: { phase: 'ready', trackKey: event.trackKey, origin: event.origin },
        captionReady: { trackKey: event.trackKey, origin: event.origin },
        cueCount: event.cueCount,
        hasWordTiming: event.hasWordTiming,
        captionIssue: null,
        translationOffline: false,
        captionWindowVersion: state.captionWindowVersion + 1,
      };
    case 'translating':
      return { ...state, captions: { phase: 'translating', pending: event.pending } };
    case 'partial':
      return { ...state, captions: { phase: 'partial', reason: event.reason } };
    case 'error':
      return {
        ...state,
        captions: { phase: 'error', reason: event.reason, canRetry: true },
        captionIssue:
          event.reason === 'offline' || event.reason === 'blocked' || event.reason === 'slow'
            ? event.reason
            : null,
        translationOffline: event.reason === 'offline' ? true : state.translationOffline,
      };
    case 'activeCue':
      return state.activeCueIndex === event.index
        ? state
        : { ...state, activeCueIndex: event.index };
    case 'window':
      return {
        ...state,
        cueCount: event.cueCount,
        hasWordTiming: event.hasWordTiming,
        captionWindowVersion: state.captionWindowVersion + 1,
      };
  }
}

function reduceWindowResized(
  state: PlayerState,
  width: number,
  height: number,
  effects: Effect[],
): PlayerState {
  const window = { width, height };
  if (state.fullscreen === 'entering' && width > height) {
    effects.push({ type: 'clearTimer', id: 'enterFallback' });
    return { ...state, window, fullscreen: 'landscape' };
  }
  if (state.fullscreen === 'exiting' && width < height) {
    effects.push({ type: 'clearTimer', id: 'exitFallback' }, { type: 'systemBars', hidden: false });
    return {
      ...state,
      window,
      fullscreen: 'portrait',
      orientationLocked: null,
      systemBarsHidden: false,
    };
  }
  return { ...state, window };
}

function reduceOrientationSettled(
  state: PlayerState,
  ok: boolean,
  orientation: 'portrait' | 'landscape',
  effects: Effect[],
): PlayerState {
  if (!ok && state.fullscreen === 'entering') {
    effects.push(
      { type: 'clearTimer', id: 'enterFallback' },
      { type: 'systemBars', hidden: false },
    );
    return { ...state, fullscreen: 'portrait', orientationLocked: null, systemBarsHidden: false };
  }
  if (ok && orientation === 'landscape' && state.fullscreen === 'entering') {
    effects.push({ type: 'clearTimer', id: 'enterFallback' });
    return { ...state, fullscreen: 'landscape' };
  }
  if (ok && orientation === 'portrait' && state.fullscreen === 'exiting') {
    effects.push({ type: 'clearTimer', id: 'exitFallback' }, { type: 'systemBars', hidden: false });
    return { ...state, fullscreen: 'portrait', orientationLocked: null, systemBarsHidden: false };
  }
  return state;
}

function reduceTranslationEvent(
  state: PlayerState,
  event: SystemEvent,
  effects: Effect[],
): PlayerState | null {
  if (event.type === 'translationProgress') {
    if (event.pending > 0) {
      return { ...state, captions: { phase: 'translating', pending: event.pending } };
    }
    if (state.captions.phase === 'translating' && state.captionReady) {
      return {
        ...state,
        captions: {
          phase: 'ready',
          trackKey: state.captionReady.trackKey,
          origin: state.captionReady.origin,
        },
      };
    }
    return state;
  }
  if (event.type === 'translationError') {
    effects.push({
      type: 'log',
      level: 'warn',
      message: 'translation error',
      data: { scope: event.scope, reason: event.reason },
    });
    return { ...state, captions: { phase: 'partial', reason: event.reason } };
  }
  if (event.type === 'translationFallback') {
    return pushNotice(state, effects, 'info', 'notices.fallbackNotice', {
      from: event.from,
      to: event.to,
      reason: playerT(event.reason === 'cooling' ? 'notices.cooling' : 'notices.unavailable'),
    });
  }
  return null;
}

export function reduceSystemEvent(
  state: PlayerState,
  event: SystemEvent,
  now: number,
): ReduceResult {
  const effects: Effect[] = [];
  switch (event.type) {
    case 'appStateChanged':
      effects.push(
        {
          type: 'setPlaybackState',
          playing: state.playing,
          foreground: event.active,
          ad: state.adPlaying,
          seeking: state.seek !== 'idle',
        },
        { type: 'keepAwake', enabled: state.settings.keepAwake && event.active },
      );
      return [
        {
          ...state,
          appActive: event.active,
          keepAwakeEnabled: state.settings.keepAwake && event.active,
        },
        effects,
      ];
    case 'windowResized':
      return [reduceWindowResized(state, event.width, event.height, effects), effects];
    case 'orientationLockSettled':
      return [reduceOrientationSettled(state, event.ok, event.orientation, effects), effects];
    case 'timer':
      return [reduceTimer(state, event.id, now, effects), effects];
    case 'settingsChanged': {
      const modeChanged = event.settings.subtitle.mode !== state.settings.subtitle.mode;
      effects.push(
        { type: 'send', command: { v: 1, cmd: 'gestures', enabled: false } },
        { type: 'keepAwake', enabled: event.settings.keepAwake && state.appActive },
      );
      return [
        {
          ...state,
          settings: event.settings,
          showTranslation: modeChanged
            ? event.settings.subtitle.mode !== 'original'
            : state.showTranslation,
          keepAwakeEnabled: event.settings.keepAwake && state.appActive,
          precision: state.precision
            ? { ...state.precision, totalPasses: Math.max(1, event.settings.subtitle.repeatCount) }
            : null,
        },
        effects,
      ];
    }
    case 'captions':
      return [reduceCaptions(state, event.event, effects), effects];
    case 'networkProbe': {
      if (state.lifecycle.phase !== 'error' || state.lifecycle.kind !== 'probe')
        return [state, effects];
      const kind = event.kind === 'slow' ? 'unavailable' : event.kind;
      return [
        {
          ...state,
          lifecycle: { phase: 'error', kind, canRetry: true },
          problem: { kind, retryable: true },
          translationOffline: event.kind === 'offline' ? true : state.translationOffline,
        },
        effects,
      ];
    }
    case 'historyLoaded':
      if (state.startAt > 0 || event.resumeAt <= 0) return [state, effects];
      return [{ ...state, startAt: event.resumeAt }, effects];
    case 'favoriteChanged':
      return [{ ...state, favorite: event.favorite }, effects];
    case 'cueFavoriteChanged':
      return [{ ...state, cueFavorite: event.active }, effects];
    case 'translationProgress':
    case 'translationError':
    case 'translationFallback': {
      const next = reduceTranslationEvent(state, event, effects);
      return [next ?? state, effects];
    }
    case 'notice':
      return [pushNotice(state, effects, event.tone, event.key, event.vars), effects];
    case 'noticeDismissed':
      return [state.notice?.id === event.id ? { ...state, notice: null } : state, effects];
  }
}
