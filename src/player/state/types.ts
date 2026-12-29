import type { InterpolationVars, LogLevel } from '../../core/foundation';
import type { Settings, SettingsPatch, SubtitleMode } from '../../core/settings';
import type { HistoryPatch } from '../../core/learning';
import type { BridgeCommand, BridgeErrorCode, BridgeEvent, QualityPref } from '../bridge/types';
import type { PlayerMessageKey } from '../i18n';

export type LoadErrorKind =
  | 'offline'
  | 'blocked'
  | 'slow'
  | 'unavailable'
  | 'probe'
  | 'restricted'
  | 'playback-error'
  | 'crashed'
  | 'bridge-error';

export type CaptionIssueKind =
  LoadErrorKind | 'no-captions' | 'video-unavailable' | 'login-required' | 'age-restricted';

export type CaptionLoadFailure =
  | 'offline'
  | 'blocked'
  | 'slow'
  | 'no-captions'
  | 'timeout'
  | 'parse'
  | 'unknown'
  | 'video-unavailable'
  | 'login-required'
  | 'age-restricted';

export type WebViewTerminationReason = 'content-process' | 'render-process';

export type PlayerLifecycle =
  | { phase: 'loading' }
  | { phase: 'ready'; paused: boolean }
  | { phase: 'buffering' }
  | { phase: 'ad' }
  | { phase: 'blocked' }
  | {
      phase: 'error';
      kind: LoadErrorKind;
      canRetry: boolean;
      code?: number | string;
    }
  | { phase: 'ended' };

export type SeekState = 'idle' | 'previewing' | 'committing' | 'stalled' | 'recovering';
export type FullscreenState = 'portrait' | 'entering' | 'landscape' | 'exiting';

export type PrecisionState = null | {
  cueIndex: number;
  pass: number;
  totalPasses: number;
  blind: boolean;
  revealed: boolean;
  translationVisible: boolean;
  elapsedMs: number;
  range: CueRange | null;
};

export type CaptionsState =
  | { phase: 'idle' }
  | { phase: 'loading'; source: 'cache' | 'store' | 'remote' }
  | { phase: 'ready'; trackKey: string; origin: 'cached' | 'browser' | 'provider' }
  | { phase: 'translating'; pending: number }
  | { phase: 'partial'; reason: string }
  | { phase: 'error'; reason: CaptionLoadFailure; canRetry: true; code?: string };

export type MorePanel =
  'main' | 'scroll' | 'listening' | 'style' | 'search' | 'export' | 'sleep' | 'record' | null;

export type SheetName = 'main' | 'more' | 'rate' | 'quality' | 'modeMenu';

export type SleepTimerPreset = 5 | 10 | 15 | 30 | 'end-of-video';

export type NoticeTone = 'info' | 'success' | 'error';

export type PlayerNotice = {
  id: number;
  tone: NoticeTone;
  key: PlayerMessageKey;
  vars?: InterpolationVars;
};

export type CueRange = {
  start: number;
  end: number;
};

export type QualityState = {
  globalPref: QualityPref;
  manualPref: QualityPref | null;
  actual: string;
  available: string[];
  switching: boolean;
  pendingStable: { value: string; since: number };
};

export type PlayerState = {
  videoId: string;
  title: string;
  author: string;
  startAt: number;
  settings: Settings;
  lifecycle: PlayerLifecycle;
  playing: boolean;
  ended: boolean;
  buffering: boolean;
  ready: boolean;
  adPlaying: boolean;
  seek: SeekState;
  pendingSeekTarget: number | null;
  seekRecovery: { target: number; count: number; at: number };
  fullscreen: FullscreenState;
  window: { width: number; height: number };
  rate: number;
  quality: QualityState;
  captions: CaptionsState;
  captionReady: { trackKey: string; origin: 'cached' | 'browser' | 'provider' } | null;
  activeCueIndex: number;
  precision: PrecisionState;
  loopSentence: boolean;
  loopRange: CueRange | null;
  sleepTimer: { preset: SleepTimerPreset | null; deadlineAt: number | null };
  sheets: { main: boolean; more: MorePanel; rate: boolean; quality: boolean; modeMenu: boolean };
  controlsVisible: boolean;
  controlsActivity: number;
  problem: {
    kind: LoadErrorKind;
    retryable: boolean;
    code?: number | string;
    detail?: string;
  } | null;
  captionIssue: CaptionIssueKind | null;
  webviewCrash: {
    count: number;
    lastAt: number;
    reason: WebViewTerminationReason | null;
  };
  bridgeErrorStreak: { code: BridgeErrorCode | null; count: number; lastAt: number };
  audioTracks: { id: string; name: string; lang?: string }[];
  currentAudioTrackId: string | null;
  audioTracksAttempts: number;
  favorite: boolean;
  cueFavorite: boolean;
  translationVisible: boolean;
  followingTranscript: boolean;
  pinnedCueIndex: number | null;
  appActive: boolean;
  notice: PlayerNotice | null;
  reloadNonce: number;
  reloadTarget: number | null;
  reloadPaused: boolean;
  orientationLocked: 'portrait' | 'landscape' | null;
  systemBarsHidden: boolean;
  keepAwakeEnabled: boolean;
  translationOffline: boolean;
  showTranslation: boolean;
  cueCount: number;
  hasWordTiming: boolean;
  captionWindowVersion: number;
};

export type TimerId =
  | 'loadTimeout'
  | 'enterFallback'
  | 'exitFallback'
  | 'sleepTick'
  | 'controlsHide'
  | 'seekSettle'
  | 'audioTracks'
  | 'precisionTick'
  | 'precisionRepeat'
  | 'readyReseek'
  | 'notice';

export type UserAction =
  | { kind: 'play' }
  | { kind: 'pause' }
  | { kind: 'toggle' }
  | { kind: 'seekPreview'; target: number }
  | { kind: 'seekCommit'; target: number }
  | { kind: 'seekCancel' }
  | { kind: 'rate'; rate: number }
  | { kind: 'setQuality'; pref: QualityPref }
  | { kind: 'setQualityGlobal'; pref: QualityPref }
  | { kind: 'openSheet'; sheet: SheetName }
  | { kind: 'closeSheet'; sheet?: SheetName }
  | { kind: 'openMorePanel'; panel: MorePanel }
  | { kind: 'startSleep'; preset: SleepTimerPreset }
  | { kind: 'cancelSleep' }
  | { kind: 'precisionEnter'; cueIndex: number; range: CueRange | null }
  | { kind: 'precisionReveal' }
  | { kind: 'precisionToggleTranslation' }
  | {
      kind: 'precisionAdvance';
      cueIndex: number;
      range: CueRange | null;
      nextCueIndex: number | null;
      nextRange: CueRange | null;
    }
  | { kind: 'precisionExit' }
  | { kind: 'retry' }
  | { kind: 'toggleFullscreen' }
  | { kind: 'toggleLoopSentence'; range: CueRange | null }
  | { kind: 'loopRepeat'; range: CueRange | null }
  | { kind: 'toggleFavorite' }
  | { kind: 'toggleCueFavorite' }
  | { kind: 'toggleTranslation' }
  | { kind: 'setSubtitleMode'; mode: SubtitleMode }
  | { kind: 'controlsActivity' }
  | { kind: 'audioTrack'; id: string }
  | { kind: 'retryCaptions' }
  | { kind: 'retranslate' }
  | { kind: 'leave' }
  | { kind: 'followTranscript' }
  | { kind: 'manualScroll' }
  | { kind: 'tapCue'; index: number; startSec: number }
  | { kind: 'share' }
  | { kind: 'openExternal'; url: string }
  | { kind: 'dismissNotice'; id: number }
  | { kind: 'patchSettings'; patch: SettingsPatch }
  | { kind: 'setSubtitlePosition'; value: number }
  | {
      kind: 'openExternalSettings';
      target: 'translation' | 'vocabulary' | 'channel' | 'youtubeAccount';
    }
  | { kind: 'exportPdf' };

export type CaptionsEvent =
  | { type: 'loadStart'; source: 'cache' | 'store' | 'remote' }
  | {
      type: 'ready';
      trackKey: string;
      origin: 'cached' | 'browser' | 'provider';
      cueCount: number;
      hasWordTiming: boolean;
    }
  | { type: 'translating'; pending: number }
  | { type: 'partial'; reason: string }
  | { type: 'error'; reason: CaptionLoadFailure; code?: string }
  | { type: 'activeCue'; index: number }
  | { type: 'window'; cueCount: number; hasWordTiming: boolean };

export type PlayerEvent =
  | {
      type: 'bridge';
      event: BridgeEvent;
      now: number;
      cueRange?: CueRange | null;
      nextCueRange?: CueRange | null;
      nextCueIndex?: number | null;
    }
  | { type: 'appStateChanged'; active: boolean }
  | {
      type: 'webviewTerminated';
      now: number;
      reason: WebViewTerminationReason;
      timeSec: number;
      playing: boolean;
    }
  | { type: 'windowResized'; width: number; height: number }
  | { type: 'orientationLockSettled'; ok: boolean; orientation: 'portrait' | 'landscape' }
  | { type: 'user'; action: UserAction; now: number }
  | { type: 'timer'; id: TimerId; now: number }
  | { type: 'settingsChanged'; settings: Settings; now: number }
  | { type: 'captions'; event: CaptionsEvent }
  | { type: 'networkProbe'; kind: LoadErrorKind }
  | { type: 'historyLoaded'; resumeAt: number }
  | { type: 'favoriteChanged'; favorite: boolean }
  | { type: 'cueFavoriteChanged'; active: boolean }
  | { type: 'translationProgress'; pending: number; translated: number; total: number }
  | { type: 'translationError'; scope: 'window' | 'auto-fill'; reason: string }
  | { type: 'translationFallback'; from: string; to: string; reason: 'cooling' | 'unavailable' }
  | { type: 'notice'; tone: NoticeTone; key: PlayerMessageKey; vars?: InterpolationVars }
  | { type: 'noticeDismissed'; id: number };

export type Effect =
  | { type: 'send'; command: BridgeCommand }
  | { type: 'armTimer'; id: TimerId; ms: number }
  | { type: 'clearTimer'; id: TimerId }
  | { type: 'recordHistory'; patch: HistoryPatch; force: boolean; playing: boolean; ended: boolean }
  | { type: 'flushHistory' }
  | { type: 'startTranslation' }
  | { type: 'stopTranslation' }
  | { type: 'setAnchor'; timeSec: number }
  | {
      type: 'setPlaybackState';
      playing: boolean;
      foreground: boolean;
      ad: boolean;
      seeking: boolean;
    }
  | { type: 'orientationLock'; orientation: 'portrait' | 'landscape' }
  | { type: 'systemBars'; hidden: boolean }
  | { type: 'keepAwake'; enabled: boolean }
  | { type: 'log'; level: LogLevel; message: string; data?: Record<string, unknown> }
  | { type: 'probeNetwork' }
  | { type: 'reloadAt'; targetSec: number; paused: boolean }
  | { type: 'requestAudioTracks'; delayMs: number }
  | { type: 'armSeekIfNeeded' }
  | { type: 'armPrecisionPause'; endSec: number }
  | { type: 'cancelPrecisionPause' }
  | { type: 'notify'; tone: NoticeTone; key: PlayerMessageKey; vars?: InterpolationVars }
  | { type: 'loadCaptions'; force: boolean }
  | { type: 'clearPreview' }
  | { type: 'cancelDrag' }
  | { type: 'resetBuffer' }
  | { type: 'recalibrate'; timeSec: number }
  | { type: 'clearSleep' }
  | { type: 'hideControls' }
  | { type: 'saveQualityPref'; pref: QualityPref }
  | { type: 'patchSettings'; patch: SettingsPatch }
  | { type: 'share' }
  | { type: 'openExternal'; url: string }
  | {
      type: 'openExternalSettings';
      target: 'translation' | 'vocabulary' | 'channel' | 'youtubeAccount';
    }
  | { type: 'exportPdf' }
  | { type: 'toggleFavorite' }
  | { type: 'toggleCueFavorite'; cueIndex: number }
  | { type: 'reload' }
  | { type: 'leave' }
  | { type: 'clearNotice'; id: number };

export type ReduceResult = [PlayerState, Effect[]];
