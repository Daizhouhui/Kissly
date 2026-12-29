import {
  BRIDGE_ERROR_ESCALATE_COUNT,
  BRIDGE_ERROR_WINDOW_MS,
  SEEK_RECOVERY_MAX_ATTEMPTS,
  SEEK_RECOVERY_WINDOW_MS,
  SEEK_SETTLE_MS,
} from '../bridge/constants';
import type { BridgeEvent } from '../bridge/types';
import { pickPreferredAudioTrack } from './audio';
import { classifyBridgeError, classifyMediaErrorCode } from './errorPolicy';
import {
  armControlsHideIfNeeded,
  exitFullscreenForProblem,
  lifecycleFromTick,
  pushNotice,
  updateAvailableQualities,
  updateQualityFromTick,
} from './reducerHelpers';
import { precisionPassAfterBoundary, precisionRevealState } from './precision';
import { shouldPauseForEndOfVideo } from './sleep';
import type { CueRange, Effect, PlayerState, ReduceResult } from './types';

type BridgeEventInput = Extract<BridgeEvent, { kind: 'tick' }>;

function reduceTick(
  state: PlayerState,
  event: BridgeEventInput,
  now: number,
  effects: Effect[],
): PlayerState {
  const adStarted = !state.adPlaying && event.adPlaying;
  const adEnded = state.adPlaying && !event.adPlaying;
  let next: PlayerState = {
    ...state,
    playing: event.playing,
    ended: event.ended,
    buffering: event.buffering,
    ready: event.ready,
    adPlaying: event.adPlaying,
    rate: Number.isFinite(event.rate) && event.rate > 0 ? event.rate : state.rate,
  };
  next = { ...next, lifecycle: lifecycleFromTick(next, event) };
  if (adStarted) {
    effects.push(
      { type: 'cancelDrag' },
      { type: 'resetBuffer' },
      { type: 'clearPreview' },
      { type: 'clearTimer', id: 'seekSettle' },
      {
        type: 'setPlaybackState',
        playing: event.playing,
        foreground: next.appActive,
        ad: true,
        seeking: false,
      },
    );
    next = { ...next, seek: 'idle', pendingSeekTarget: null };
  }
  if (adEnded) {
    effects.push(
      { type: 'recalibrate', timeSec: event.timeSec },
      {
        type: 'setPlaybackState',
        playing: event.playing,
        foreground: next.appActive,
        ad: false,
        seeking: next.seek !== 'idle',
      },
    );
  }
  if (event.adPlaying) return next;
  if (event.ended && shouldPauseForEndOfVideo(next.sleepTimer.preset, true)) {
    effects.push(
      { type: 'send', command: { v: 1, cmd: 'pause' } },
      { type: 'clearSleep' },
      { type: 'clearTimer', id: 'sleepTick' },
    );
    next = pushNotice(
      {
        ...next,
        sleepTimer: { preset: null, deadlineAt: null },
        playing: false,
        lifecycle: { phase: 'ended' },
      },
      effects,
      'info',
      'notices.sleepEnded',
    );
  }
  if (
    next.seek === 'committing' &&
    next.pendingSeekTarget != null &&
    Math.abs(event.timeSec - next.pendingSeekTarget) <= 1
  ) {
    effects.push({ type: 'clearPreview' }, { type: 'clearTimer', id: 'seekSettle' });
    next = { ...next, seek: 'idle', pendingSeekTarget: null };
  }
  const quality = updateQualityFromTick(next.quality, event, now);
  if (quality !== next.quality) next = { ...next, quality };
  effects.push({ type: 'setAnchor', timeSec: event.timeSec });
  const playingChanged = state.playing !== event.playing;
  const seekChanged = state.seek !== next.seek;
  if (playingChanged || seekChanged) {
    effects.push({
      type: 'setPlaybackState',
      playing: event.playing,
      foreground: next.appActive,
      ad: false,
      seeking: next.seek !== 'idle',
    });
  }
  if (event.timeSec >= 1 || state.startAt >= 1) {
    const duration = event.durationSec > 0 ? event.durationSec : undefined;
    effects.push({
      type: 'recordHistory',
      patch: {
        videoId: next.videoId,
        title: next.title,
        author: next.author,
        progress: duration ? Math.max(0, Math.min(1, event.timeSec / duration)) : 0,
        resumeAt: Math.max(0, event.timeSec),
        duration,
        lastWatchedAt: now,
      },
      force: (state.playing && !event.playing) || event.ended,
      playing: event.playing,
      ended: event.ended,
    });
  }
  if ((event.ready || event.playing) && next.lifecycle.phase !== 'error') {
    effects.push({ type: 'clearTimer', id: 'loadTimeout' });
  }
  if (playingChanged) {
    if (event.playing) {
      armControlsHideIfNeeded(next, effects);
    } else {
      next = { ...next, controlsVisible: true };
      effects.push({ type: 'clearTimer', id: 'controlsHide' });
    }
  }
  return next;
}

function reduceReady(state: PlayerState, effects: Effect[]): PlayerState {
  effects.push(
    { type: 'clearTimer', id: 'loadTimeout' },
    { type: 'send', command: { v: 1, cmd: 'qualitySettings', pref: state.quality.globalPref } },
    { type: 'send', command: { v: 1, cmd: 'gestures', enabled: false } },
    { type: 'armSeekIfNeeded' },
    { type: 'requestAudioTracks', delayMs: 320 },
  );
  if (state.startAt > 0) effects.push({ type: 'armTimer', id: 'readyReseek', ms: 1500 });
  if (state.precision?.range) {
    effects.push(
      { type: 'send', command: { v: 1, cmd: 'seek', toSec: state.precision.range.start + 0.01 } },
      { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: state.precision.range.end } },
    );
  } else if (state.loopSentence && state.loopRange) {
    effects.push({ type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: state.loopRange.end } });
  }
  return {
    ...state,
    lifecycle: { phase: 'ready', paused: !state.playing },
    problem: null,
    captionIssue: null,
    webviewCrash: { count: 0, lastAt: 0, reason: null },
    bridgeErrorStreak: { code: null, count: 0, lastAt: 0 },
  };
}

function reduceAudioTracks(
  state: PlayerState,
  event: Extract<BridgeEvent, { kind: 'audio-tracks' }>,
  effects: Effect[],
): PlayerState {
  if (!event.tracks.length) {
    const attempts = state.audioTracksAttempts + 1;
    if (attempts <= 3) effects.push({ type: 'armTimer', id: 'audioTracks', ms: 800 });
    return { ...state, audioTracksAttempts: attempts };
  }
  effects.push({ type: 'clearTimer', id: 'audioTracks' });
  const currentId = event.currentId ?? state.currentAudioTrackId;
  const picked = pickPreferredAudioTrack(
    event.tracks,
    state.settings.learningLang,
    state.settings.speechAccent,
  );
  if (picked?.id && picked.id !== currentId) {
    effects.push({ type: 'send', command: { v: 1, cmd: 'audioTrack', id: picked.id } });
  }
  return {
    ...state,
    audioTracks: event.tracks,
    currentAudioTrackId: currentId,
    audioTracksAttempts: 0,
  };
}

function reduceSeekStalled(
  state: PlayerState,
  event: Extract<BridgeEvent, { kind: 'seek-stalled' }>,
  now: number,
  effects: Effect[],
): PlayerState {
  const target = Math.floor(event.targetSec);
  if (!Number.isFinite(target) || target <= 0) return state;
  const previous = state.seekRecovery;
  const count =
    previous.target === target && now - previous.at < SEEK_RECOVERY_WINDOW_MS ? previous.count : 0;
  if (count >= SEEK_RECOVERY_MAX_ATTEMPTS) {
    effects.push({
      type: 'log',
      level: 'warn',
      message: 'seek recovery limit reached',
      data: { target, count },
    });
    return state;
  }
  effects.push(
    { type: 'clearPreview' },
    { type: 'clearTimer', id: 'seekSettle' },
    { type: 'reloadAt', targetSec: target, paused: event.paused },
  );
  return {
    ...state,
    seek: 'recovering',
    pendingSeekTarget: null,
    seekRecovery: { target, count: count + 1, at: now },
    reloadTarget: target,
    reloadPaused: event.paused,
    reloadNonce: state.reloadNonce + 1,
  };
}

function reduceCueEnded(
  state: PlayerState,
  event: Extract<BridgeEvent, { kind: 'cue-ended' }>,
  cueRange: CueRange | null | undefined,
  nextCueRange: CueRange | null | undefined,
  nextCueIndex: number | null | undefined,
  effects: Effect[],
): PlayerState {
  const precision = state.precision;
  if (precision) {
    const total = Math.max(1, precision.totalPasses);
    if (precision.pass < total) {
      const { nextPass } = precisionPassAfterBoundary(precision.pass, total);
      const intervalMs = Math.max(0, state.settings.subtitle.repeatInterval) * 1000;
      if (intervalMs > 0) {
        effects.push({ type: 'armTimer', id: 'precisionRepeat', ms: intervalMs });
      } else if (precision.range) {
        effects.push(
          { type: 'send', command: { v: 1, cmd: 'seek', toSec: precision.range.start + 0.01 } },
          { type: 'send', command: { v: 1, cmd: 'play' } },
          { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: precision.range.end } },
        );
      }
      return { ...state, precision: { ...precision, pass: nextPass } };
    }
    if (state.settings.subtitle.autoNext && nextCueRange && nextCueIndex != null) {
      const reveal = precisionRevealState(
        state.settings.subtitle.listeningOriginalMode,
        state.settings.subtitle.listeningTranslationMode,
      );
      effects.push(
        { type: 'send', command: { v: 1, cmd: 'seek', toSec: nextCueRange.start + 0.01 } },
        { type: 'send', command: { v: 1, cmd: 'play' } },
        { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: nextCueRange.end } },
      );
      return {
        ...state,
        precision: {
          ...precision,
          cueIndex: nextCueIndex,
          pass: 1,
          range: nextCueRange,
          revealed: reveal.revealed,
          translationVisible: reveal.translationVisible,
          elapsedMs: 0,
        },
      };
    }
    return state;
  }
  if (state.loopSentence && cueRange) {
    effects.push(
      { type: 'send', command: { v: 1, cmd: 'seek', toSec: cueRange.start + 0.01 } },
      { type: 'send', command: { v: 1, cmd: 'play' } },
      { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: cueRange.end } },
    );
    return { ...state, playing: true, lifecycle: { phase: 'ready', paused: false } };
  }
  effects.push({
    type: 'log',
    level: 'debug',
    message: 'cue-ended',
    data: { timeSec: event.timeSec },
  });
  return state;
}

function reduceProblem(
  state: PlayerState,
  event: Extract<BridgeEvent, { kind: 'problem' }>,
  effects: Effect[],
): PlayerState {
  effects.push(
    { type: 'clearTimer', id: 'loadTimeout' },
    { type: 'clearTimer', id: 'controlsHide' },
    { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: -1 } },
    {
      type: 'setPlaybackState',
      playing: false,
      foreground: state.appActive,
      ad: false,
      seeking: false,
    },
  );
  let next: PlayerState = {
    ...state,
    playing: false,
    ready: false,
    adPlaying: false,
    buffering: false,
    controlsVisible: true,
  };
  next = exitFullscreenForProblem(next, effects);
  const rawCode =
    typeof event.code === 'number' && Number.isFinite(event.code) && event.code > 0
      ? event.code
      : undefined;
  const raw = rawCode === undefined ? {} : { code: rawCode };
  effects.push({
    type: 'log',
    level: 'warn',
    message: 'video problem',
    data: { reason: event.reason, code: rawCode ?? 0 },
  });
  const media = classifyMediaErrorCode(rawCode);
  if (media) {
    return {
      ...next,
      lifecycle: {
        phase: 'error',
        kind: media.kind,
        canRetry: media.retryable,
        code: media.code,
      },
      problem: { kind: media.kind, retryable: media.retryable, code: media.code },
    };
  }
  if (event.reason === 'unavailable-text') {
    return {
      ...next,
      lifecycle: { phase: 'error', kind: 'unavailable', canRetry: true, ...raw },
      problem: { kind: 'unavailable', retryable: true, ...raw },
    };
  }
  effects.push({ type: 'probeNetwork' });
  return {
    ...next,
    lifecycle: { phase: 'error', kind: 'probe', canRetry: true },
    problem: { kind: 'probe', retryable: true },
  };
}

function enterBridgeError(
  state: PlayerState,
  code: string,
  detail: string | undefined,
  effects: Effect[],
): PlayerState {
  effects.push(
    { type: 'clearTimer', id: 'loadTimeout' },
    { type: 'clearTimer', id: 'controlsHide' },
  );
  let next: PlayerState = {
    ...state,
    playing: false,
    ready: false,
    adPlaying: false,
    buffering: false,
    controlsVisible: true,
  };
  next = exitFullscreenForProblem(next, effects);
  return {
    ...next,
    lifecycle: { phase: 'error', kind: 'bridge-error', canRetry: true, code },
    problem: {
      kind: 'bridge-error',
      retryable: true,
      code,
      ...(detail ? { detail } : {}),
    },
  };
}

export function reduceBridgeEvent(
  state: PlayerState,
  event: BridgeEvent,
  now: number,
  cueRange: CueRange | null | undefined,
  nextCueRange: CueRange | null | undefined,
  nextCueIndex: number | null | undefined,
): ReduceResult {
  const effects: Effect[] = [];
  switch (event.kind) {
    case 'ready':
      return [reduceReady(state, effects), effects];
    case 'tick':
      return [reduceTick(state, event, now, effects), effects];
    case 'qualities':
      return [
        { ...state, quality: updateAvailableQualities(state.quality, event.available) },
        effects,
      ];
    case 'audio-tracks':
      return [reduceAudioTracks(state, event, effects), effects];
    case 'audio-track-result': {
      if (event.ok) {
        effects.push({
          type: 'notify',
          tone: 'info',
          key: 'notices.audioTrackSwitched',
          vars: { name: event.name ?? event.id },
        });
        return [{ ...state, currentAudioTrackId: event.id }, effects];
      }
      effects.push({ type: 'notify', tone: 'error', key: 'notices.audioTrackFailed' });
      return [state, effects];
    }
    case 'seek-stalled':
      return [reduceSeekStalled(state, event, now, effects), effects];
    case 'cue-ended':
      return [reduceCueEnded(state, event, cueRange, nextCueRange, nextCueIndex, effects), effects];
    case 'gesture-seek':
      effects.push({ type: 'armTimer', id: 'seekSettle', ms: SEEK_SETTLE_MS });
      return [{ ...state, seek: 'committing', pendingSeekTarget: event.targetSec }, effects];
    case 'problem':
      return [reduceProblem(state, event, effects), effects];
    case 'blocked':
      effects.push({ type: 'clearTimer', id: 'loadTimeout' });
      return [
        {
          ...state,
          lifecycle: { phase: 'blocked' },
          problem: { kind: 'blocked', retryable: true },
          playing: false,
        },
        effects,
      ];
    case 'error': {
      effects.push({
        type: 'log',
        level: 'warn',
        message: 'bridge error',
        data: { code: event.code, where: event.where, detail: event.detail },
      });
      if (state.lifecycle.phase === 'error' || state.lifecycle.phase === 'blocked') {
        return [state, effects];
      }
      const policy = classifyBridgeError(event.code);
      if (policy === 'fatal') {
        return [enterBridgeError(state, event.code, event.detail, effects), effects];
      }
      const recent =
        state.bridgeErrorStreak.code === event.code &&
        now - state.bridgeErrorStreak.lastAt <= BRIDGE_ERROR_WINDOW_MS;
      const count = (recent ? state.bridgeErrorStreak.count : 0) + 1;
      const streak = { code: event.code, count, lastAt: now };
      const withStreak = { ...state, bridgeErrorStreak: streak };
      if (policy === 'repeated' && count >= BRIDGE_ERROR_ESCALATE_COUNT) {
        return [enterBridgeError(withStreak, event.code, event.detail, effects), effects];
      }
      return [withStreak, effects];
    }
    case 'caption-payload':
    case 'caption-error':
      return [state, effects];
  }
}
