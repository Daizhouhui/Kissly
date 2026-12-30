import { applySettingsPatch, clampSubtitleRange } from '../../core/settings';
import { LOAD_TIMEOUT_MS, SEEK_SETTLE_MS } from '../bridge/constants';
import type { QualityPref } from '../bridge/types';
import { playerT } from '../i18n';
import { precisionRevealState } from './precision';
import { armControlsHideIfNeeded, closeAllSheets, pushNotice } from './reducerHelpers';
import { sleepDeadline, sleepPresetLabelKey } from './sleep';
import type { Effect, PlayerState, ReduceResult, UserAction } from './types';

function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.5, Math.min(2, Math.round(rate * 100) / 100));
}

function reducePlaybackAction(
  state: PlayerState,
  action: UserAction,
  effects: Effect[],
): PlayerState | null {
  if (action.kind === 'play') {
    effects.push(
      { type: 'send', command: { v: 1, cmd: 'play' } },
      {
        type: 'setPlaybackState',
        playing: true,
        foreground: state.appActive,
        ad: state.adPlaying,
        seeking: false,
      },
    );
    const next = { ...state, playing: true, lifecycle: { phase: 'ready' as const, paused: false } };
    armControlsHideIfNeeded(next, effects);
    return next;
  }
  if (action.kind === 'pause') {
    effects.push(
      { type: 'send', command: { v: 1, cmd: 'pause' } },
      { type: 'clearTimer', id: 'controlsHide' },
      {
        type: 'setPlaybackState',
        playing: false,
        foreground: state.appActive,
        ad: state.adPlaying,
        seeking: false,
      },
      { type: 'flushHistory' },
    );
    return {
      ...state,
      playing: false,
      lifecycle: { phase: 'ready', paused: true },
      controlsVisible: true,
    };
  }
  if (action.kind === 'toggle') {
    effects.push({ type: 'send', command: { v: 1, cmd: 'toggle' } });
    return state;
  }
  return null;
}

function reduceSeekAction(
  state: PlayerState,
  action: UserAction,
  effects: Effect[],
): PlayerState | null {
  if (action.kind === 'seekPreview') {
    effects.push({ type: 'clearTimer', id: 'controlsHide' });
    return {
      ...state,
      seek: 'previewing',
      pendingSeekTarget: action.target,
      controlsVisible: true,
    };
  }
  if (action.kind === 'seekCommit') {
    effects.push(
      { type: 'send', command: { v: 1, cmd: 'seek', toSec: action.target } },
      { type: 'armTimer', id: 'seekSettle', ms: SEEK_SETTLE_MS },
      { type: 'clearTimer', id: 'controlsHide' },
      {
        type: 'setPlaybackState',
        playing: state.playing,
        foreground: state.appActive,
        ad: state.adPlaying,
        seeking: true,
      },
    );
    return {
      ...state,
      seek: 'committing',
      pendingSeekTarget: action.target,
      controlsVisible: true,
    };
  }
  if (action.kind === 'seekCancel') {
    effects.push({ type: 'clearPreview' });
    return { ...state, seek: 'idle', pendingSeekTarget: null };
  }
  return null;
}

function reduceSheetAction(
  state: PlayerState,
  action: UserAction,
  effects: Effect[],
): PlayerState | null {
  if (action.kind === 'openSheet') {
    effects.push({ type: 'clearTimer', id: 'controlsHide' });
    const sheets = closeAllSheets();
    if (action.sheet === 'main') {
      sheets.main = true;
      sheets.more = 'main';
    } else if (action.sheet === 'more') {
      sheets.main = true;
      sheets.more = 'main';
    } else {
      sheets[action.sheet] = true;
    }
    if (action.sheet === 'quality') {
      effects.push({ type: 'send', command: { v: 1, cmd: 'qualities' } });
    }
    return { ...state, sheets, controlsVisible: true };
  }
  if (action.kind === 'closeSheet') {
    if (!action.sheet) return { ...state, sheets: closeAllSheets() };
    const sheets = { ...state.sheets };
    if (action.sheet === 'main' || action.sheet === 'more') {
      sheets.main = false;
      sheets.more = null;
    } else {
      sheets[action.sheet] = false;
    }
    return { ...state, sheets };
  }
  if (action.kind === 'openMorePanel') {
    return {
      ...state,
      sheets: { ...closeAllSheets(), main: true, more: action.panel },
      controlsVisible: true,
    };
  }
  return null;
}

function reduceQualityAction(
  state: PlayerState,
  action: UserAction,
  effects: Effect[],
): PlayerState | null {
  if (action.kind === 'setQuality') {
    const manualPref = action.pref === 'auto' ? null : action.pref;
    effects.push({ type: 'send', command: { v: 1, cmd: 'quality', pref: action.pref } });
    return {
      ...state,
      quality: { ...state.quality, manualPref, switching: true },
      sheets: { ...state.sheets, quality: false },
    };
  }
  if (action.kind === 'setQualityGlobal') {
    effects.push(
      { type: 'saveQualityPref', pref: action.pref },
      { type: 'send', command: { v: 1, cmd: 'qualitySettings', pref: action.pref } },
    );
    return {
      ...state,
      quality: { ...state.quality, globalPref: action.pref, manualPref: null, switching: true },
    };
  }
  if (action.kind === 'rate') {
    const rate = clampRate(action.rate);
    effects.push({ type: 'send', command: { v: 1, cmd: 'rate', rate } });
    return { ...state, rate, sheets: { ...state.sheets, rate: false } };
  }
  return null;
}

function reduceSleepAction(
  state: PlayerState,
  action: UserAction,
  effects: Effect[],
  now: number,
): PlayerState | null {
  if (action.kind === 'startSleep') {
    const deadlineAt = sleepDeadline(action.preset, now);
    if (deadlineAt != null) effects.push({ type: 'armTimer', id: 'sleepTick', ms: 500 });
    else effects.push({ type: 'clearTimer', id: 'sleepTick' });
    const next = {
      ...state,
      sleepTimer: { preset: action.preset, deadlineAt },
      sheets: { ...state.sheets, more: null, main: false },
    };
    if (action.preset === 'end-of-video') {
      return pushNotice(next, effects, 'success', 'notices.sleepSetEnd');
    }
    return pushNotice(next, effects, 'success', 'notices.sleepSet', {
      time: playerT(sleepPresetLabelKey(action.preset)),
    });
  }
  if (action.kind === 'cancelSleep') {
    effects.push({ type: 'clearTimer', id: 'sleepTick' });
    return pushNotice(
      { ...state, sleepTimer: { preset: null, deadlineAt: null } },
      effects,
      'info',
      'notices.sleepCancelled',
    );
  }
  return null;
}

function reducePrecisionAction(
  state: PlayerState,
  action: UserAction,
  effects: Effect[],
): PlayerState | null {
  if (action.kind === 'precisionEnter') {
    const reveal = precisionRevealState(
      state.settings.subtitle.listeningOriginalMode,
      state.settings.subtitle.listeningTranslationMode,
    );
    const totalPasses = Math.max(1, state.settings.subtitle.repeatCount);
    effects.push(
      { type: 'clearTimer', id: 'controlsHide' },
      { type: 'armTimer', id: 'precisionTick', ms: 1000 },
      { type: 'send', command: { v: 1, cmd: 'play' } },
    );
    if (action.range) {
      effects.push(
        { type: 'send', command: { v: 1, cmd: 'seek', toSec: action.range.start + 0.01 } },
        { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: action.range.end } },
      );
    }
    return {
      ...state,
      playing: true,
      lifecycle: { phase: 'ready', paused: false },
      precision: {
        cueIndex: action.cueIndex,
        pass: 1,
        totalPasses,
        blind: true,
        revealed: reveal.revealed,
        translationVisible: reveal.translationVisible,
        elapsedMs: 0,
        range: action.range,
      },
      controlsVisible: true,
    };
  }
  if (action.kind === 'precisionReveal') {
    if (!state.precision) return state;
    const translationVisible =
      state.settings.subtitle.listeningTranslationMode === 'tap'
        ? true
        : state.precision.translationVisible;
    return { ...state, precision: { ...state.precision, revealed: true, translationVisible } };
  }
  if (action.kind === 'precisionToggleTranslation') {
    if (!state.precision) return state;
    return {
      ...state,
      precision: { ...state.precision, translationVisible: !state.precision.translationVisible },
    };
  }
  if (action.kind === 'precisionAdvance') {
    if (!state.precision) return state;
    effects.push(
      { type: 'armTimer', id: 'precisionTick', ms: 1000 },
      { type: 'send', command: { v: 1, cmd: 'play' } },
    );
    if (action.range) {
      effects.push(
        { type: 'send', command: { v: 1, cmd: 'seek', toSec: action.range.start + 0.01 } },
        { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: action.range.end } },
      );
    }
    return {
      ...state,
      playing: true,
      lifecycle: { phase: 'ready', paused: false },
      precision: {
        ...state.precision,
        cueIndex: action.cueIndex,
        pass: 1,
        range: action.range,
        elapsedMs: 0,
      },
    };
  }
  if (action.kind === 'precisionExit') {
    effects.push(
      { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: -1 } },
      { type: 'clearTimer', id: 'precisionTick' },
      { type: 'clearTimer', id: 'precisionRepeat' },
    );
    return { ...state, precision: null };
  }
  return null;
}

function reduceLoopAction(
  state: PlayerState,
  action: UserAction,
  effects: Effect[],
): PlayerState | null {
  if (action.kind === 'toggleLoopSentence') {
    const loopSentence = !state.loopSentence;
    if (loopSentence && action.range) {
      effects.push({ type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: action.range.end } });
    } else if (!loopSentence && !state.precision) {
      effects.push({ type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: -1 } });
    }
    return { ...state, loopSentence, loopRange: loopSentence ? action.range : null };
  }
  if (action.kind === 'loopRepeat') {
    if (!state.loopSentence || !action.range) return state;
    effects.push(
      { type: 'send', command: { v: 1, cmd: 'seek', toSec: action.range.start + 0.01 } },
      { type: 'send', command: { v: 1, cmd: 'play' } },
      { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: action.range.end } },
    );
    return { ...state, playing: true, lifecycle: { phase: 'ready', paused: false } };
  }
  return null;
}

function reduceSettingsAction(
  state: PlayerState,
  action: UserAction,
  effects: Effect[],
): PlayerState | null {
  if (action.kind === 'patchSettings') {
    const settings = applySettingsPatch(state.settings, action.patch);
    effects.push(
      { type: 'patchSettings', patch: action.patch },
      { type: 'send', command: { v: 1, cmd: 'gestures', enabled: false } },
      { type: 'keepAwake', enabled: settings.keepAwake && state.appActive },
    );
    const modeChanged = settings.subtitle.mode !== state.settings.subtitle.mode;
    const hideVideoOn = settings.subtitle.hideVideo && !state.settings.subtitle.hideVideo;
    const precision = state.precision
      ? {
          ...state.precision,
          totalPasses: Math.max(1, settings.subtitle.repeatCount),
        }
      : null;
    const next: PlayerState = {
      ...state,
      settings,
      precision,
      showTranslation: modeChanged ? settings.subtitle.mode !== 'original' : state.showTranslation,
      keepAwakeEnabled: settings.keepAwake && state.appActive,
    };
    if (hideVideoOn) {
      return pushNotice(next, effects, 'info', 'notices.videoHidden');
    }
    return next;
  }
  if (action.kind === 'setSubtitleMode') {
    const settings = applySettingsPatch(state.settings, {
      subtitle: { ...state.settings.subtitle, mode: action.mode },
    });
    effects.push({ type: 'patchSettings', patch: { subtitle: { mode: action.mode } } });
    return {
      ...state,
      settings,
      showTranslation: action.mode !== 'original',
      sheets: { ...state.sheets, modeMenu: false },
    };
  }
  if (action.kind === 'setSubtitlePosition') {
    const value = clampSubtitleRange('landscapePosition', action.value, 1);
    const settings = applySettingsPatch(state.settings, {
      subtitle: { ...state.settings.subtitle, landscapePosition: value },
    });
    effects.push({
      type: 'patchSettings',
      patch: { subtitle: { landscapePosition: value } },
    });
    return { ...state, settings };
  }
  return null;
}

function reduceMiscAction(
  state: PlayerState,
  action: UserAction,
  effects: Effect[],
): PlayerState | null {
  switch (action.kind) {
    case 'retry':
      effects.push(
        { type: 'send', command: { v: 1, cmd: 'pauseAt', endSec: -1 } },
        { type: 'clearTimer', id: 'controlsHide' },
        { type: 'clearTimer', id: 'precisionTick' },
        { type: 'clearTimer', id: 'precisionRepeat' },
        { type: 'clearTimer', id: 'sleepTick' },
        { type: 'clearTimer', id: 'seekSettle' },
        { type: 'clearTimer', id: 'audioTracks' },
        { type: 'armTimer', id: 'loadTimeout', ms: LOAD_TIMEOUT_MS },
        { type: 'reload' },
      );
      if (state.captionIssue) effects.push({ type: 'loadCaptions', force: false });
      return {
        ...state,
        lifecycle: { phase: 'loading' },
        playing: false,
        ended: false,
        ready: false,
        adPlaying: false,
        buffering: false,
        problem: null,
        captionIssue: null,
        seek: 'idle',
        pendingSeekTarget: null,
        seekRecovery: { target: -1, count: 0, at: 0 },
        reloadNonce: state.reloadNonce + 1,
        reloadTarget: null,
        reloadPaused: false,
        translationOffline: false,
        controlsVisible: true,
        precision: null,
        loopSentence: false,
        loopRange: null,
        sleepTimer: { preset: null, deadlineAt: null },
        sheets: closeAllSheets(),
        audioTracks: [],
        currentAudioTrackId: null,
        audioTracksAttempts: 0,
        cueFavorite: false,
        notice: null,
        webviewCrash: { count: 0, lastAt: 0, reason: null },
        bridgeErrorStreak: { code: null, count: 0, lastAt: 0 },
      };
    case 'toggleFullscreen':
      if (state.fullscreen === 'portrait') {
        effects.push(
          { type: 'systemBars', hidden: true },
          { type: 'orientationLock', orientation: 'landscape' },
          { type: 'armTimer', id: 'enterFallback', ms: 900 },
        );
        return {
          ...state,
          fullscreen: 'entering',
          orientationLocked: 'landscape',
          systemBarsHidden: true,
        };
      }
      if (state.fullscreen === 'entering') {
        effects.push(
          { type: 'clearTimer', id: 'enterFallback' },
          { type: 'orientationLock', orientation: 'portrait' },
          { type: 'systemBars', hidden: false },
        );
        return {
          ...state,
          fullscreen: 'portrait',
          orientationLocked: null,
          systemBarsHidden: false,
        };
      }
      if (state.fullscreen === 'landscape') {
        effects.push(
          { type: 'orientationLock', orientation: 'portrait' },
          { type: 'armTimer', id: 'exitFallback', ms: 700 },
        );
        return { ...state, fullscreen: 'exiting', orientationLocked: 'portrait' };
      }
      effects.push(
        { type: 'clearTimer', id: 'exitFallback' },
        { type: 'orientationLock', orientation: 'landscape' },
      );
      return { ...state, fullscreen: 'landscape', orientationLocked: 'landscape' };
    case 'toggleFavorite':
      effects.push({ type: 'toggleFavorite' });
      return state;
    case 'toggleCueFavorite':
      effects.push({ type: 'toggleCueFavorite', cueIndex: state.activeCueIndex });
      return state;
    case 'toggleTranslation':
      return { ...state, showTranslation: !state.showTranslation };
    case 'controlsActivity': {
      const next = {
        ...state,
        controlsVisible: true,
        controlsActivity: state.controlsActivity + 1,
      };
      armControlsHideIfNeeded(next, effects);
      return next;
    }
    case 'audioTrack':
      effects.push({ type: 'send', command: { v: 1, cmd: 'audioTrack', id: action.id } });
      return state;
    case 'retryCaptions':
      effects.push({ type: 'loadCaptions', force: true });
      return {
        ...state,
        captionIssue: null,
        captions: { phase: 'loading', source: 'remote' },
      };
    case 'retranslate':
      effects.push({ type: 'loadCaptions', force: true });
      return {
        ...state,
        captionIssue: null,
        captions: { phase: 'loading', source: 'remote' },
      };
    case 'leave':
      effects.push({ type: 'flushHistory' }, { type: 'stopTranslation' }, { type: 'leave' });
      return state;
    case 'followTranscript':
      return { ...state, followingTranscript: true, pinnedCueIndex: null };
    case 'manualScroll':
      return { ...state, followingTranscript: false };
    case 'tapCue':
      effects.push(
        { type: 'send', command: { v: 1, cmd: 'seek', toSec: action.startSec + 0.01 } },
        { type: 'send', command: { v: 1, cmd: 'play' } },
      );
      return {
        ...state,
        pinnedCueIndex: action.index,
        followingTranscript: false,
        playing: true,
        lifecycle: { phase: 'ready', paused: false },
      };
    case 'share':
      effects.push({ type: 'share' });
      return state;
    case 'openExternal':
      effects.push({ type: 'openExternal', url: action.url });
      return state;
    case 'dismissNotice':
      return state.notice?.id === action.id ? { ...state, notice: null } : state;
    case 'openExternalSettings':
      effects.push({ type: 'openExternalSettings', target: action.target });
      return state;
    case 'exportPdf':
      effects.push({ type: 'exportPdf' });
      return state;
    default:
      return null;
  }
}

export function reduceUserAction(
  state: PlayerState,
  action: UserAction,
  now: number,
): ReduceResult {
  const effects: Effect[] = [];
  const next =
    reducePlaybackAction(state, action, effects) ??
    reduceSeekAction(state, action, effects) ??
    reduceSheetAction(state, action, effects) ??
    reduceQualityAction(state, action, effects) ??
    reduceSleepAction(state, action, effects, now) ??
    reducePrecisionAction(state, action, effects) ??
    reduceLoopAction(state, action, effects) ??
    reduceSettingsAction(state, action, effects) ??
    reduceMiscAction(state, action, effects) ??
    state;
  return [next, effects];
}

export type { QualityPref };
