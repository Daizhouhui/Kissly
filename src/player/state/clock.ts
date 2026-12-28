export type PlaybackClockStore = {
  get: () => number;
  set: (value: number) => void;
  subscribe: (listener: () => void) => () => void;
};

const MIN_STEP_SECONDS = 0.001;

export function createPlaybackClock(initial = 0): PlaybackClockStore {
  let value = Number.isFinite(initial) ? initial : 0;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next: number) => {
      if (!Number.isFinite(next)) return;
      if (Math.abs(next - value) < MIN_STEP_SECONDS) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type BufferState = {
  duration: number;
  bufferedStart: number;
  bufferedEnd: number;
};

export type BufferStore = {
  get: () => BufferState;
  set: (patch: Partial<BufferState>) => void;
  reset: () => void;
  subscribe: (listener: () => void) => () => void;
};

export function createBufferStore(initial: Partial<BufferState> = {}): BufferStore {
  let state: BufferState = {
    duration: Number.isFinite(initial.duration) ? Number(initial.duration) : 0,
    bufferedStart: Number.isFinite(initial.bufferedStart) ? Number(initial.bufferedStart) : 0,
    bufferedEnd: Number.isFinite(initial.bufferedEnd) ? Number(initial.bufferedEnd) : 0,
  };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (patch) => {
      let changed = false;
      const next = { ...state };
      if (
        patch.duration !== undefined &&
        Number.isFinite(patch.duration) &&
        patch.duration !== state.duration
      ) {
        next.duration = patch.duration;
        changed = true;
      }
      if (
        patch.bufferedStart !== undefined &&
        Number.isFinite(patch.bufferedStart) &&
        patch.bufferedStart !== state.bufferedStart
      ) {
        next.bufferedStart = patch.bufferedStart;
        changed = true;
      }
      if (
        patch.bufferedEnd !== undefined &&
        Number.isFinite(patch.bufferedEnd) &&
        patch.bufferedEnd !== state.bufferedEnd
      ) {
        next.bufferedEnd = patch.bufferedEnd;
        changed = true;
      }
      if (!changed) return;
      state = next;
      listeners.forEach((listener) => listener());
    },
    reset: () => {
      if (state.duration === 0 && state.bufferedStart === 0 && state.bufferedEnd === 0) return;
      state = { duration: 0, bufferedStart: 0, bufferedEnd: 0 };
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function extrapolateKaraokeTime(input: {
  baseSec: number;
  lastReportAt: number;
  now: number;
  rate: number;
  durationSec: number;
}): number {
  const base = Number.isFinite(input.baseSec) ? input.baseSec : 0;
  const elapsed = Math.max(0, (input.now - input.lastReportAt) / 1000);
  const rate = Number.isFinite(input.rate) && input.rate > 0 ? input.rate : 1;
  const drift = Math.min(1.5, elapsed * rate);
  const cap =
    Number.isFinite(input.durationSec) && input.durationSec > 0
      ? input.durationSec
      : Number.MAX_SAFE_INTEGER;
  return Math.min(cap, base + drift);
}

export function hasWordTiming(tokens: Array<{ start?: number; end?: number }>): boolean {
  return tokens.some((token) => typeof token.start === 'number' && typeof token.end === 'number');
}
