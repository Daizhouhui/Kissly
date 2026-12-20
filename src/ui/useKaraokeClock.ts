import { useEffect, useState } from 'react';

type ClockRefs = {
  progressRef: { current: { current: number; duration: number } };
  rateRef: { current: number };
  lastReportAtRef: { current: number };
};

type KaraokeClockHost = ClockRefs & {
  enabled: boolean;
  playing: boolean;
  current: number;
};

/**
 * Smooth 10 Hz karaoke clock isolated to the component that renders tokens.
 * Keeping this local avoids re-rendering the entire player screen while the
 * video is playing.
 */
export function useKaraokeClock({
  enabled,
  playing,
  current,
  progressRef,
  rateRef,
  lastReportAtRef,
}: KaraokeClockHost) {
  const [liveTime, setLiveTime] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    if (!playing) {
      setLiveTime(progressRef.current.current || current || 0);
      return;
    }
    setLiveTime(progressRef.current.current || 0);
    const timer = setInterval(() => {
      const base = progressRef.current.current;
      const elapsed = Math.max(
        0,
        (Date.now() - lastReportAtRef.current) / 1000
      );
      const drift = Math.min(1.5, elapsed * (rateRef.current || 1));
      const durationCap = progressRef.current.duration || Number.MAX_SAFE_INTEGER;
      setLiveTime(Math.min(durationCap, base + drift));
    }, 100);
    return () => clearInterval(timer);
  }, [enabled, playing, current, progressRef, rateRef, lastReportAtRef]);

  return liveTime;
}

export function hasWordTiming(
  tokens: Array<{ start?: number; end?: number }>
): boolean {
  return tokens.some(
    (token) => typeof token.start === 'number' && typeof token.end === 'number'
  );
}