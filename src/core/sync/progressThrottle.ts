import { systemClock, type Clock, type TimerHandle } from '../foundation/clock';
import type { Logger } from '../foundation/log';
import { err, ok, toAppError, type Result } from '../foundation/result';

/** Minimum gap between two progress-only uploads. */
export const PROGRESS_MIN_INTERVAL_MS = 3 * 60 * 1000;

export type ProgressThrottleOptions = {
  clock?: Clock;
  minIntervalMs?: number;
  isEnabled: () => boolean | Promise<boolean>;
  syncProgress: () => Promise<Result<unknown>>;
  logger?: Logger;
  onSynced?: (at: number) => void;
};

export type ProgressThrottle = {
  markDirty(): void;
  flush(): Promise<Result<void>>;
  isDirty(): boolean;
  dispose(): void;
};

/**
 * Called whenever the history list changes. The actual PUT is deferred so a
 * video watched for an hour produces a handful of writes instead of thousands.
 * `flush()` bypasses the throttle (used when the app goes to the background,
 * where a pending timer may never fire).
 */
export function createProgressThrottle(options: ProgressThrottleOptions): ProgressThrottle {
  const clock = options.clock ?? systemClock;
  const minIntervalMs = options.minIntervalMs ?? PROGRESS_MIN_INTERVAL_MS;
  let lastSyncAt = 0;
  let dirty = false;
  let revision = 0;
  let timer: TimerHandle | undefined;
  let inFlight: Promise<Result<void>> | null = null;
  let disposed = false;

  const clearTimer = () => {
    if (timer !== undefined) {
      clock.clearTimeout(timer);
      timer = undefined;
    }
  };

  const run = async (): Promise<Result<void>> => {
    if (disposed || !dirty) return ok(undefined);
    try {
      const enabled = await options.isEnabled();
      if (!enabled) return ok(undefined);
    } catch (error) {
      const appError = toAppError(error, 'unknown');
      options.logger?.warn('progress throttle enabled check failed', undefined, appError);
      return err(appError);
    }
    const startedRevision = revision;
    const result = await options.syncProgress();
    if (disposed) return ok(undefined);
    if (!result.ok) {
      // Keep the dirty flag so the next session boundary retries the write.
      dirty = true;
      options.logger?.warn('progress sync failed', undefined, result.error);
      return err(result.error);
    }
    if (revision === startedRevision) dirty = false;
    lastSyncAt = clock.now();
    options.onSynced?.(lastSyncAt);
    return ok(undefined);
  };

  const flush = (): Promise<Result<void>> => {
    if (disposed) return Promise.resolve(ok(undefined));
    clearTimer();
    if (inFlight) return inFlight;
    const promise = run().finally(() => {
      if (inFlight === promise) inFlight = null;
    });
    inFlight = promise;
    return promise;
  };

  return {
    markDirty() {
      if (disposed) return;
      dirty = true;
      revision += 1;
      if (timer !== undefined) return;
      const wait = Math.max(0, minIntervalMs - (clock.now() - lastSyncAt));
      timer = clock.setTimeout(() => {
        timer = undefined;
        void flush();
      }, wait);
    },
    flush,
    isDirty: () => dirty,
    dispose() {
      disposed = true;
      revision += 1;
      clearTimer();
    },
  };
}
