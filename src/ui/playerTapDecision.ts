export type PlayerGestureSide = 'left' | 'right' | 'center';

export type PlayerTapDecision = 'doubleSeek' | 'tapNow' | 'tapLater';

/**
 * Decide what a completed tap should do. Kept pure so click / double-click
 * ordering can be tested without mounting the gesture responder.
 */
export function decidePlayerTap(input: {
  gestureEnabled: boolean;
  side: PlayerGestureSide;
  lastAt: number;
  lastSide: PlayerGestureSide;
  now: number;
  doubleWindowMs?: number;
}): PlayerTapDecision {
  if (!input.gestureEnabled || input.side === 'center') return 'tapNow';
  const windowMs = input.doubleWindowMs ?? 320;
  if (
    input.now - input.lastAt < windowMs &&
    input.lastSide === input.side
  ) {
    return 'doubleSeek';
  }
  return 'tapLater';
}