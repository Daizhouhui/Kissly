import type { Settings } from '../../core/settings';
import type { QualityPref } from '../bridge/types';
import { reduceBridgeEvent } from './reducerBridge';
import { reduceSystemEvent } from './reducerSystem';
import { reduceUserAction } from './reducerUser';
import type { PlayerEvent, PlayerState, ReduceResult } from './types';

export type InitialStateInput = {
  videoId: string;
  title: string;
  author: string;
  startAt: number;
  settings: Settings;
  qualityPref: QualityPref;
  window: { width: number; height: number };
};

export function createInitialState(input: InitialStateInput): PlayerState {
  const startAt = Number.isFinite(input.startAt) && input.startAt > 0 ? input.startAt : 0;
  return {
    videoId: input.videoId,
    title: input.title,
    author: input.author,
    startAt,
    settings: input.settings,
    lifecycle: { phase: 'loading' },
    playing: false,
    ended: false,
    buffering: false,
    ready: false,
    adPlaying: false,
    seek: 'idle',
    pendingSeekTarget: null,
    seekRecovery: { target: -1, count: 0, at: 0 },
    fullscreen: 'portrait',
    window: input.window,
    rate: 1,
    quality: {
      globalPref: input.qualityPref,
      manualPref: null,
      actual: '',
      available: [],
      switching: false,
      pendingStable: { value: '', since: 0 },
    },
    captions: { phase: 'idle' },
    captionReady: null,
    activeCueIndex: -1,
    precision: null,
    loopSentence: false,
    loopRange: null,
    sleepTimer: { preset: null, deadlineAt: null },
    sheets: { main: false, more: null, rate: false, quality: false, modeMenu: false },
    controlsVisible: true,
    controlsActivity: 0,
    problem: null,
    captionIssue: null,
    webviewCrash: { count: 0, lastAt: 0, reason: null },
    bridgeErrorStreak: { code: null, count: 0, lastAt: 0 },
    audioTracks: [],
    currentAudioTrackId: null,
    audioTracksAttempts: 0,
    favorite: false,
    cueFavorite: false,
    translationVisible: input.settings.subtitle.mode !== 'original',
    followingTranscript: true,
    pinnedCueIndex: null,
    appActive: true,
    notice: null,
    reloadNonce: 0,
    reloadTarget: null,
    reloadPaused: false,
    orientationLocked: null,
    systemBarsHidden: false,
    keepAwakeEnabled: input.settings.keepAwake,
    translationOffline: false,
    showTranslation: input.settings.subtitle.mode !== 'original',
    cueCount: 0,
    hasWordTiming: false,
    captionWindowVersion: 0,
  };
}

export function playerReducer(state: PlayerState, event: PlayerEvent): ReduceResult {
  switch (event.type) {
    case 'bridge':
      return reduceBridgeEvent(
        state,
        event.event,
        event.now,
        event.cueRange,
        event.nextCueRange,
        event.nextCueIndex,
      );
    case 'user':
      return reduceUserAction(state, event.action, event.now);
    default:
      return reduceSystemEvent(state, event, 'now' in event ? event.now : 0);
  }
}
