import { systemClock, type Clock } from '../foundation/clock';
import type { Logger } from '../foundation/log';
import { err, ok, type Result } from '../foundation/result';

export const AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000;
export const AUTO_SYNC_RETRY_INTERVAL_MS = 60 * 1000;

export type AutoSyncOptions = {
  clock?: Clock;
  isEnabled: () => boolean | Promise<boolean>;
  syncNow: () => Promise<Result<unknown>>;
  intervalMs?: number;
  retryIntervalMs?: number;
  logger?: Logger;
};

export type AutoSync = {
  /** Runs a sync when enabled and the interval elapsed; `true` when it ran. */
  maybeAutoSync(): Promise<Result<boolean>>;
};

/**
 * Automatic sync timing: at most once every 10 minutes, retrying after 1
 * minute when the previous attempt failed. Disabled WebDAV is a no-op.
 */
export function createAutoSync(options: AutoSyncOptions): AutoSync {
  const clock = options.clock ?? systemClock;
  const intervalMs = options.intervalMs ?? AUTO_SYNC_INTERVAL_MS;
  const retryIntervalMs = options.retryIntervalMs ?? AUTO_SYNC_RETRY_INTERVAL_MS;
  let lastAttempt: number | null = null;
  let lastFailed = false;

  return {
    async maybeAutoSync() {
      let enabled = false;
      try {
        enabled = await options.isEnabled();
      } catch (error) {
        options.logger?.warn('auto sync enabled check failed', undefined, error);
        return ok(false);
      }
      if (!enabled) return ok(false);
      const interval = lastFailed ? retryIntervalMs : intervalMs;
      const now = clock.now();
      if (lastAttempt !== null && now - lastAttempt < interval) return ok(false);
      lastAttempt = now;
      const result = await options.syncNow();
      if (result.ok) {
        lastFailed = false;
        return ok(true);
      }
      lastFailed = true;
      options.logger?.warn('auto sync failed', undefined, result.error);
      return err(result.error);
    },
  };
}
