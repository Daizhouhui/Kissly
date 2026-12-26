import type { PlayerMessageKey } from '../i18n';
import { isFullscreenLayoutActive } from './fullscreen';
import { qualityLabelForActual, qualityLabelForPref } from './quality';
import { sleepTimerRemainingMs } from './sleep';
import type { LoadErrorKind, PlayerState } from './types';

export function selectIsLandscape(state: PlayerState): boolean {
  return state.window.width > state.window.height;
}

export function selectIsFullscreenLayout(state: PlayerState): boolean {
  return isFullscreenLayoutActive({
    fullscreen: state.fullscreen !== 'portrait',
    exiting: state.fullscreen === 'exiting',
    windowWidth: state.window.width,
    windowHeight: state.window.height,
  });
}

export function selectControlsHidden(state: PlayerState): boolean {
  return !state.controlsVisible && state.playing && !state.adPlaying && !state.precision;
}

export function selectActiveSheet(
  state: PlayerState,
): 'main' | 'rate' | 'quality' | 'modeMenu' | null {
  if (state.sheets.quality) return 'quality';
  if (state.sheets.rate) return 'rate';
  if (state.sheets.modeMenu) return 'modeMenu';
  if (state.sheets.main) return 'main';
  return null;
}

export function selectAnySheetOpen(state: PlayerState): boolean {
  return selectActiveSheet(state) !== null || state.sheets.more !== null;
}

export function selectIsBuffering(state: PlayerState): boolean {
  return state.lifecycle.phase === 'buffering' || (state.buffering && state.playing);
}

export function selectIsEnded(state: PlayerState): boolean {
  return state.lifecycle.phase === 'ended' || state.ended;
}

export function selectIsAd(state: PlayerState): boolean {
  return state.adPlaying || state.lifecycle.phase === 'ad';
}

export function selectErrorKind(state: PlayerState): LoadErrorKind | null {
  if (state.lifecycle.phase === 'error') return state.lifecycle.kind;
  if (state.lifecycle.phase === 'blocked') return 'blocked';
  return null;
}

export function selectProblemTitleKey(kind: LoadErrorKind): PlayerMessageKey {
  switch (kind) {
    case 'offline':
      return 'video.offlineTitle';
    case 'blocked':
      return 'video.blockedTitle';
    case 'slow':
      return 'video.slowTitle';
    case 'unavailable':
      return 'video.unavailableTitle';
    case 'probe':
      return 'video.errorTitle';
  }
}

export function selectProblemMessageKey(kind: LoadErrorKind): PlayerMessageKey {
  switch (kind) {
    case 'offline':
      return 'video.offlineMessage';
    case 'blocked':
      return 'video.blockedMessage';
    case 'slow':
      return 'video.slowMessage';
    case 'unavailable':
      return 'video.unavailable';
    case 'probe':
      return 'video.errorHint';
  }
}

export function selectCaptionIssueKey(issue: LoadErrorKind): PlayerMessageKey {
  switch (issue) {
    case 'offline':
      return 'captions.offline';
    case 'blocked':
      return 'captions.blocked';
    case 'slow':
      return 'captions.slow';
    case 'unavailable':
      return 'captions.noCaption';
    case 'probe':
      return 'captions.loadFailed';
  }
}

export function selectCaptionBadgeKey(state: PlayerState): PlayerMessageKey | null {
  switch (state.captions.phase) {
    case 'loading':
      return 'captions.loadingShort';
    case 'translating':
      return 'captions.translatingShort';
    case 'partial':
      return 'captions.partialShort';
    case 'error':
      return 'captions.errorShort';
    case 'idle':
    case 'ready':
      return null;
  }
}

export function selectQualityLabel(state: PlayerState): string {
  const pref = state.quality.manualPref ?? state.quality.globalPref;
  if (pref !== 'auto') return qualityLabelForPref(pref);
  if (state.quality.actual) return qualityLabelForActual(state.quality.actual);
  return qualityLabelForPref('auto');
}

export function selectShowTranslation(state: PlayerState): boolean {
  if (state.precision) return state.precision.translationVisible;
  return state.showTranslation;
}

export function selectPrecisionRevealed(state: PlayerState): boolean {
  if (!state.precision) return true;
  return !state.precision.blind || state.precision.revealed;
}

export function selectSleepRemainingMs(state: PlayerState, now: number): number {
  return sleepTimerRemainingMs(state.sleepTimer.deadlineAt, now);
}

export function selectSeekDisplayTime(
  seek: PlayerState['seek'],
  pendingSeekTarget: number | null,
  timeSec: number,
): number {
  if (seek === 'previewing' || seek === 'committing') {
    return pendingSeekTarget ?? timeSec;
  }
  return timeSec;
}

export function selectActiveCueIndex(state: PlayerState): number {
  if (state.precision) return state.precision.cueIndex;
  return state.activeCueIndex;
}

export function selectShowControls(state: PlayerState): boolean {
  if (state.lifecycle.phase === 'loading') return false;
  if (state.lifecycle.phase === 'error' || state.lifecycle.phase === 'blocked') return true;
  if (state.precision) return true;
  return state.controlsVisible;
}

export function selectShowBufferingSpinner(state: PlayerState): boolean {
  return state.lifecycle.phase === 'buffering' && !state.adPlaying && !state.ended;
}

export function selectShowCaptionIssue(state: PlayerState): boolean {
  return state.captionIssue !== null && state.captions.phase !== 'loading';
}
