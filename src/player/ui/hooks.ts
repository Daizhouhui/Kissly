import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { i18n, type InterpolationVars } from '../../core/foundation';
import { playerT, type PlayerMessageKey } from '../i18n';
import { extrapolateKaraokeTime } from '../state/clock';
import type { PlayerController } from '../state/controller';
import type { PlayerState } from '../state/types';
import { TIMERS } from './theme';

export function usePlayerSelector<T>(
  controller: PlayerController,
  selector: (state: PlayerState) => T,
  equals: (a: T, b: T) => boolean = Object.is,
): T {
  const cache = useRef<{ state: PlayerState; value: T } | null>(null);
  const getSnapshot = (): T => {
    const state = controller.getState();
    const cached = cache.current;
    if (cached && cached.state === state) return cached.value;
    const value = selector(state);
    if (cached && equals(cached.value, value)) {
      cache.current = { state, value: cached.value };
      return cached.value;
    }
    cache.current = { state, value };
    return value;
  };
  return useSyncExternalStore(controller.subscribe, getSnapshot, getSnapshot);
}

export function usePlaybackClock(controller: PlayerController): number {
  const clock = controller.getClock();
  return useSyncExternalStore(clock.subscribe, clock.get, clock.get);
}

export function useBuffer(controller: PlayerController): {
  duration: number;
  bufferedStart: number;
  bufferedEnd: number;
} {
  const buffer = controller.getBuffer();
  return useSyncExternalStore(buffer.subscribe, buffer.get, buffer.get);
}

export function usePlayerT(): (key: PlayerMessageKey, vars?: InterpolationVars) => string {
  useSyncExternalStore(
    i18n.subscribe,
    () => i18n.language,
    () => i18n.language,
  );
  return playerT;
}

export function useKaraokeClock(
  controller: PlayerController,
  enabled: boolean,
  playing: boolean,
): number {
  const base = usePlaybackClock(controller);
  const buffer = useBuffer(controller);
  const rate = usePlayerSelector(controller, (state) => state.rate);
  const lastReportAtRef = useRef(Date.now());
  const lastBaseRef = useRef(base);
  if (base !== lastBaseRef.current) {
    lastBaseRef.current = base;
    lastReportAtRef.current = Date.now();
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled || !playing) return;
    const timer = setInterval(() => setNow(Date.now()), TIMERS.karaokeHighlight);
    return () => clearInterval(timer);
  }, [enabled, playing]);
  if (!enabled || !playing) return base;
  return extrapolateKaraokeTime({
    baseSec: base,
    lastReportAt: lastReportAtRef.current,
    now,
    rate,
    durationSec: buffer.duration,
  });
}
