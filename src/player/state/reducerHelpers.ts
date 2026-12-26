import type { InterpolationVars } from '../../core/foundation';
import { QUALITY_CHIP_HOLD_MS } from '../bridge/constants';
import type { BridgeEvent } from '../bridge/types';
import type { PlayerMessageKey } from '../i18n';
import { nextStableQuality, normalizeAvailableLevels } from './quality';
import type { Effect, NoticeTone, PlayerLifecycle, PlayerState, QualityState } from './types';

export const NOTICE_DURATION_MS = 2600;

export function pushNotice(
  state: PlayerState,
  effects: Effect[],
  tone: NoticeTone,
  key: PlayerMessageKey,
  vars?: InterpolationVars,
): PlayerState {
  const id = (state.notice?.id ?? 0) + 1;
  effects.push({ type: 'armTimer', id: 'notice', ms: NOTICE_DURATION_MS });
  return { ...state, notice: { id, tone, key, vars } };
}

export function lifecycleFromTick(state: PlayerState, event: BridgeEvent): PlayerLifecycle {
  if (event.kind !== 'tick') return state.lifecycle;
  if (state.lifecycle.phase === 'error' || state.lifecycle.phase === 'blocked') {
    return state.lifecycle;
  }
  if (event.adPlaying) return { phase: 'ad' };
  if (event.ended) return { phase: 'ended' };
  if (!event.ready) {
    return state.lifecycle.phase === 'loading' ? state.lifecycle : { phase: 'buffering' };
  }
  if (event.buffering) return { phase: 'buffering' };
  return { phase: 'ready', paused: !event.playing };
}

export function updateQualityFromTick(
  quality: QualityState,
  event: Extract<BridgeEvent, { kind: 'tick' }>,
  now: number,
): QualityState {
  const incoming = String(event.quality ?? '').trim();
  if (!incoming) return quality;
  if (event.qualitySwitching) {
    if (incoming === quality.actual && quality.pendingStable.value === '') return quality;
    return {
      ...quality,
      actual: incoming,
      switching: true,
      pendingStable: { value: '', since: 0 },
    };
  }
  if (incoming === quality.actual) {
    if (quality.pendingStable.value === '' && !quality.switching) return quality;
    return { ...quality, switching: false, pendingStable: { value: '', since: 0 } };
  }
  const stable = nextStableQuality(
    quality.actual,
    quality.pendingStable,
    incoming,
    now,
    QUALITY_CHIP_HOLD_MS,
  );
  return {
    ...quality,
    switching: false,
    pendingStable: stable.state,
    actual: stable.commit ?? quality.actual,
  };
}

export function updateAvailableQualities(quality: QualityState, available: unknown): QualityState {
  const next = normalizeAvailableLevels(available);
  if (!next.length) return quality;
  if (
    next.length === quality.available.length &&
    next.every((item, index) => item === quality.available[index])
  ) {
    return quality;
  }
  return { ...quality, available: next };
}

export function exitFullscreenForProblem(state: PlayerState, effects: Effect[]): PlayerState {
  if (state.fullscreen === 'portrait') return state;
  effects.push({ type: 'clearTimer', id: 'enterFallback' });
  effects.push({ type: 'orientationLock', orientation: 'portrait' });
  effects.push({ type: 'armTimer', id: 'exitFallback', ms: 700 });
  return {
    ...state,
    fullscreen: 'exiting',
    orientationLocked: 'portrait',
  };
}

export function closeAllSheets(): PlayerState['sheets'] {
  return { main: false, more: null, rate: false, quality: false, modeMenu: false };
}

export function anySheetOpen(sheets: PlayerState['sheets']): boolean {
  return sheets.main || sheets.rate || sheets.quality || sheets.modeMenu || sheets.more !== null;
}

export function armControlsHideIfNeeded(state: PlayerState, effects: Effect[]): void {
  if (
    state.playing &&
    !state.adPlaying &&
    !state.precision &&
    !anySheetOpen(state.sheets) &&
    state.lifecycle.phase !== 'error' &&
    state.lifecycle.phase !== 'blocked'
  ) {
    effects.push({ type: 'armTimer', id: 'controlsHide', ms: 3000 });
  }
}
