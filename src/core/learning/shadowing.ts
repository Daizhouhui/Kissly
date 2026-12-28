import type { Clock } from '../foundation/clock';
import { AppError } from '../foundation/result';

/**
 * Follow-read (shadowing) session state machine.
 *
 * The UI wires expo-audio recording/playback to these actions; the state
 * transitions, elapsed timer and error handling stay pure and testable.
 */

export type ShadowingPhase = 'idle' | 'recording' | 'recorded' | 'playing' | 'error';

export type ShadowingState = {
  phase: ShadowingPhase;
  startedAt?: number;
  elapsedSeconds: number;
  recordingUri?: string;
  error?: AppError;
};

export type ShadowingAction =
  | { type: 'start-recording'; at: number }
  | { type: 'tick'; at: number }
  | { type: 'stop-recording'; uri?: string }
  | { type: 'play' }
  | { type: 'playback-ended' }
  | { type: 'discard' }
  | { type: 'fail'; error: AppError };

export const INITIAL_SHADOWING_STATE: ShadowingState = {
  phase: 'idle',
  elapsedSeconds: 0,
};

export function shadowingReducer(state: ShadowingState, action: ShadowingAction): ShadowingState {
  switch (action.type) {
    case 'start-recording':
      return { phase: 'recording', startedAt: action.at, elapsedSeconds: 0 };
    case 'tick': {
      if (state.phase !== 'recording' || state.startedAt === undefined) return state;
      const elapsedSeconds = Math.max(0, Math.floor((action.at - state.startedAt) / 1000));
      return elapsedSeconds === state.elapsedSeconds ? state : { ...state, elapsedSeconds };
    }
    case 'stop-recording':
      if (state.phase !== 'recording') return state;
      if (!action.uri) {
        return {
          phase: 'error',
          elapsedSeconds: state.elapsedSeconds,
          error: AppError.storage('Recording file was not produced'),
        };
      }
      return {
        phase: 'recorded',
        elapsedSeconds: state.elapsedSeconds,
        recordingUri: action.uri,
      };
    case 'play':
      if (state.phase !== 'recorded' || !state.recordingUri) return state;
      return { ...state, phase: 'playing' };
    case 'playback-ended':
      if (state.phase !== 'playing') return state;
      return { ...state, phase: 'recorded' };
    case 'discard':
      return { ...INITIAL_SHADOWING_STATE };
    case 'fail':
      return {
        phase: 'error',
        elapsedSeconds: state.elapsedSeconds,
        recordingUri: state.recordingUri,
        error: action.error,
      };
  }
}

export type ShadowingSession = {
  getState(): ShadowingState;
  startRecording(): ShadowingState;
  tick(): ShadowingState;
  stopRecording(uri?: string): ShadowingState;
  play(): ShadowingState;
  playbackEnded(): ShadowingState;
  discard(): ShadowingState;
  fail(error: unknown): ShadowingState;
};

export function createShadowingSession(clock: Clock): ShadowingSession {
  let state = INITIAL_SHADOWING_STATE;
  const dispatch = (action: ShadowingAction) => {
    state = shadowingReducer(state, action);
    return state;
  };
  return {
    getState: () => state,
    startRecording: () => dispatch({ type: 'start-recording', at: clock.now() }),
    tick: () => dispatch({ type: 'tick', at: clock.now() }),
    stopRecording: (uri) => dispatch({ type: 'stop-recording', uri }),
    play: () => dispatch({ type: 'play' }),
    playbackEnded: () => dispatch({ type: 'playback-ended' }),
    discard: () => dispatch({ type: 'discard' }),
    fail: (error) =>
      dispatch({
        type: 'fail',
        error: error instanceof AppError ? error : AppError.unknown(undefined, { cause: error }),
      }),
  };
}
