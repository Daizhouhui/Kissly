import {
  inContinueWatching,
  mergeHistoryEntry,
  parseStartAt,
  remainingSeconds,
  resumeAtOf,
  resumeTarget,
  watchedFraction,
  type HistoryItem,
  type HistoryPatch,
} from '../../core/learning';
import type { Clock } from '../../core/foundation';
import {
  DURATION_CHANGE_TOLERANCE,
  PROGRESS_PERSIST_INTERVAL_MS,
  PROGRESS_PERSIST_MIN_DELTA_SEC,
} from '../bridge/constants';

export {
  inContinueWatching,
  mergeHistoryEntry,
  parseStartAt,
  remainingSeconds,
  resumeAtOf,
  resumeTarget,
  watchedFraction,
};
export type { HistoryItem, HistoryPatch };

export function durationChangedSignificantly(previous: number, next: number): boolean {
  if (!Number.isFinite(previous) || !Number.isFinite(next)) return false;
  if (previous <= 0 || next <= 0) return false;
  return Math.abs(next - previous) / previous > DURATION_CHANGE_TOLERANCE;
}

export function shouldPersistProgress(input: {
  lastPersistedAt: number;
  lastPersistedSec: number;
  now: number;
  timeSec: number;
  force: boolean;
}): boolean {
  if (input.force) return true;
  if (!Number.isFinite(input.timeSec)) return false;
  if (input.now - input.lastPersistedAt < PROGRESS_PERSIST_INTERVAL_MS) return false;
  return Math.abs(input.timeSec - input.lastPersistedSec) >= PROGRESS_PERSIST_MIN_DELTA_SEC;
}

export function shouldRecordProgress(timeSec: number, hasReachedPlayback: boolean): boolean {
  if (hasReachedPlayback) return true;
  return Number.isFinite(timeSec) && timeSec >= 1;
}

export type ProgressWriter = {
  record(patch: HistoryPatch, now?: number): Promise<unknown> | unknown;
};

export type ProgressPersisterOptions = {
  clock: Clock;
  writer: ProgressWriter;
  videoId: string;
  title: string;
  author: string;
  thumbnail?: string;
  startAt?: number;
};

export type ProgressRecord = {
  patch: HistoryPatch;
  force: boolean;
  playing: boolean;
  ended: boolean;
};

export type ProgressPersister = {
  record(input: ProgressRecord): boolean;
  flush(): boolean;
  reset(): void;
  hasReachedPlayback(): boolean;
  lastPersistedSec(): number;
};

/**
 * Persists resume progress with the reference rule: every 5s when playback
 * moved at least 0.5s, plus immediately on pause/ended/leave. Samples before
 * 1s of playback never create an entry, and frames where duration jumps by
 * more than 20% (ads / quality switches) are skipped.
 */
export function createProgressPersister(options: ProgressPersisterOptions): ProgressPersister {
  const { clock, writer, videoId, title, author, thumbnail } = options;
  let lastPersistedAt = 0;
  let lastPersistedSec = 0;
  let lastTimeSec = 0;
  let lastDuration = 0;
  let lastPlaying = false;
  let reached = (options.startAt ?? 0) >= 1;
  let disposed = false;

  const persist = (timeSec: number, durationSec: number, force: boolean, now: number): boolean => {
    if (disposed) return false;
    if (
      !shouldPersistProgress({
        lastPersistedAt,
        lastPersistedSec,
        now,
        timeSec,
        force,
      })
    ) {
      return false;
    }
    const duration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : undefined;
    const progress = duration ? Math.max(0, Math.min(1, timeSec / duration)) : 0;
    const patch: HistoryPatch = {
      videoId,
      title,
      author,
      thumbnail,
      progress,
      resumeAt: Math.max(0, timeSec),
      duration,
      lastWatchedAt: now,
    };
    lastPersistedAt = now;
    lastPersistedSec = timeSec;
    void Promise.resolve(writer.record(patch, now)).catch(() => undefined);
    return true;
  };

  return {
    record(input) {
      if (disposed) return false;
      const timeSec = input.patch.resumeAt ?? 0;
      const durationSec = input.patch.duration ?? 0;
      if (durationChangedSignificantly(lastDuration, durationSec)) {
        lastDuration = durationSec;
        return false;
      }
      if (durationSec > 0) lastDuration = durationSec;
      lastTimeSec = timeSec;
      if (shouldRecordProgress(timeSec, reached)) reached = true;
      const pausedNow = lastPlaying && !input.playing;
      lastPlaying = input.playing;
      if (!reached) return false;
      const now = input.patch.lastWatchedAt ?? clock.now();
      const force = input.force || pausedNow || input.ended;
      return persist(timeSec, durationSec, force, now);
    },
    flush() {
      if (!reached) return false;
      return persist(lastTimeSec, lastDuration, true, clock.now());
    },
    reset() {
      disposed = true;
    },
    hasReachedPlayback() {
      return reached;
    },
    lastPersistedSec() {
      return lastPersistedSec;
    },
  };
}
