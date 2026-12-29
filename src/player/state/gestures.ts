export const LONG_PRESS_MS = 460;
export const RATE_HOLD = 2;
export const DOUBLE_WINDOW_MS = 320;
export const SEEK_STEP_SEC = 10;
export const MOVE_CANCEL_DP = 12;
export const TAP_DELAY_MS = 260;
export const CONTROLS_HIDE_MS = 3000;

export type GestureSide = 'left' | 'right' | 'center';

export type TapDecision = 'doubleSeek' | 'tapNow' | 'tapLater';

export type GestureDecision =
  | 'toggleControls'
  | 'togglePlay'
  | 'seekBackward10'
  | 'seekForward10'
  | 'rateHoldStart'
  | 'rateHoldEnd'
  | 'none';

export function sideFromX(x: number, width: number): GestureSide {
  if (!Number.isFinite(x) || !Number.isFinite(width) || width <= 0) return 'center';
  if (x < width / 3) return 'left';
  if (x > (width * 2) / 3) return 'right';
  return 'center';
}

/**
 * Legacy-compatible tap decision: center taps and disabled gestures fire
 * immediately; side taps wait for the double-tap window.
 */
export function decidePlayerTap(input: {
  gestureEnabled: boolean;
  side: GestureSide;
  lastAt: number;
  lastSide: GestureSide;
  now: number;
  doubleWindowMs?: number;
}): TapDecision {
  if (!input.gestureEnabled || input.side === 'center') return 'tapNow';
  const windowMs = input.doubleWindowMs ?? DOUBLE_WINDOW_MS;
  if (input.now - input.lastAt < windowMs && input.lastSide === input.side) return 'doubleSeek';
  return 'tapLater';
}

export type DecideGesturesInput = {
  gesturesEnabled: boolean;
  side: GestureSide;
  lastTapAt: number;
  lastTapSide: GestureSide;
  now: number;
  movedDy: number;
  holdMs: number;
  playing: boolean;
  adPlaying: boolean;
  controlsOpen: boolean;
  /** Active sheets/panels block foreground gesture decisions. */
  sheetOpen?: boolean;
};

/**
 * Pure gesture decision for a completed touch. Ads never receive gestures,
 * moving past the cancel threshold drops the gesture, a long press starts the
 * temporary 2× hold, and single taps still work when gestures are disabled.
 */
export function decideGestures(input: DecideGesturesInput): GestureDecision {
  if (input.sheetOpen) return 'none';
  if (input.adPlaying) return 'none';
  if (Math.abs(input.movedDy) > MOVE_CANCEL_DP) return 'none';
  if (input.holdMs >= LONG_PRESS_MS) {
    return input.gesturesEnabled && input.playing ? 'rateHoldStart' : 'none';
  }
  if (!input.gesturesEnabled) {
    return input.side === 'center' ? 'togglePlay' : 'toggleControls';
  }
  if (input.side === 'center') return 'togglePlay';
  const withinWindow = input.now - input.lastTapAt < DOUBLE_WINDOW_MS;
  if (withinWindow && input.lastTapSide === input.side) {
    return input.side === 'right' ? 'seekForward10' : 'seekBackward10';
  }
  return 'toggleControls';
}

export function clampSeekTarget(target: number, duration: number): number | null {
  if (!Number.isFinite(target)) return null;
  if (!Number.isFinite(duration) || duration <= 0) return null;
  return Math.max(0, Math.min(duration, target));
}

export function rateHoldRestore(baseRate: number): number {
  return Number.isFinite(baseRate) && baseRate > 0 ? baseRate : 1;
}
