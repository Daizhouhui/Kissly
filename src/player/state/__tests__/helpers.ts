import { DEFAULT_SETTINGS } from '../../../core/settings';
import type { BridgeEvent } from '../../bridge/types';
import { createInitialState, playerReducer } from '../reducer';
import type { Effect, PlayerEvent, PlayerState, ReduceResult, UserAction } from '../types';

export function makeState(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    ...createInitialState({
      videoId: 'vid',
      title: 'Title',
      author: 'Author',
      startAt: 0,
      settings: DEFAULT_SETTINGS,
      qualityPref: 'auto',
      window: { width: 400, height: 800 },
    }),
    ...overrides,
  };
}

export function tick(overrides: Partial<Extract<BridgeEvent, { kind: 'tick' }>> = {}) {
  return {
    v: 1 as const,
    kind: 'tick' as const,
    timeSec: 10,
    durationSec: 100,
    bufferedStart: 0,
    bufferedEnd: 30,
    playing: true,
    ended: false,
    ready: true,
    buffering: false,
    rate: 1,
    adPlaying: false,
    quality: 'hd720',
    qualityPref: 'auto' as const,
    qualitySwitching: false,
    ...overrides,
  };
}

export function bridge(
  state: PlayerState,
  event: BridgeEvent,
  extra: Partial<Extract<PlayerEvent, { type: 'bridge' }>> = {},
): ReduceResult {
  return playerReducer(state, { type: 'bridge', event, now: 1000, ...extra });
}

export function user(state: PlayerState, action: UserAction, now = 1000): ReduceResult {
  return playerReducer(state, { type: 'user', action, now });
}

export function sys(
  state: PlayerState,
  event: Exclude<PlayerEvent, { type: 'bridge' } | { type: 'user' }>,
): ReduceResult {
  return playerReducer(state, event);
}

export function hasEffect(effects: Effect[], type: Effect['type']): boolean {
  return effects.some((effect) => effect.type === type);
}

export function findEffects<T extends Effect['type']>(
  effects: Effect[],
  type: T,
): Extract<Effect, { type: T }>[] {
  return effects.filter((effect): effect is Extract<Effect, { type: T }> => effect.type === type);
}
