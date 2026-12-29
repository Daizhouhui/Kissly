import { systemClock, type Clock } from '../foundation/clock';
import type { Logger } from '../foundation/log';
import type { Result } from '../foundation/result';
import { createAutoSync } from './autoSync';
import { createProgressThrottle } from './progressThrottle';
import { createSyncService } from './service';
import type { SyncAdapter, SyncStatus, SyncSummary, SyncTransport } from './types';

export type SyncFacadeOptions = {
  transport: SyncTransport;
  adapter: SyncAdapter;
  clock?: Clock;
  logger?: Logger;
  /** Whether WebDAV sync is enabled (settings.webdav.enabled). Defaults to true. */
  isEnabled?: () => boolean | Promise<boolean>;
  onStatus?: (status: SyncStatus) => void;
  progressMinIntervalMs?: number;
  autoSyncIntervalMs?: number;
  autoSyncRetryIntervalMs?: number;
};

export type SyncFacade = {
  /** Full sync: subscriptions, favorites, sentences, vocabulary, progress, settings. */
  syncNow(): Promise<Result<SyncSummary>>;
  testConnection(): Promise<Result<void>>;
  /** Called whenever the history list changes; throttles progress uploads. */
  markProgressDirty(): void;
  /** Upload resume points right now, bypassing the throttle. */
  flushProgressNow(): Promise<Result<void>>;
  /** Automatic sync entry (10 min interval, 1 min retry after failure). */
  maybeAutoSync(): Promise<Result<boolean>>;
  dispose(): void;
};

/**
 * Facade wiring the sync service, progress throttle and auto-sync timing.
 * The new module entry point is `src/core/sync/facade.ts`; the legacy
 * `src/core/sync/index.ts` stays untouched for the old app until app-shell
 * migrates.
 */
export function createSyncFacade(options: SyncFacadeOptions): SyncFacade {
  const clock = options.clock ?? systemClock;
  const isEnabled = options.isEnabled ?? (() => true);
  const service = createSyncService({
    transport: options.transport,
    adapter: options.adapter,
    clock,
    logger: options.logger,
    onStatus: options.onStatus,
  });
  const throttle = createProgressThrottle({
    clock,
    minIntervalMs: options.progressMinIntervalMs,
    isEnabled,
    syncProgress: () => service.syncProgressOnly(),
    logger: options.logger,
  });
  const autoSync = createAutoSync({
    clock,
    isEnabled,
    syncNow: () => service.syncNow(),
    intervalMs: options.autoSyncIntervalMs,
    retryIntervalMs: options.autoSyncRetryIntervalMs,
    logger: options.logger,
  });

  return {
    syncNow: () => service.syncNow(),
    testConnection: () => service.testConnection(),
    markProgressDirty: () => throttle.markDirty(),
    flushProgressNow: () => throttle.flush(),
    maybeAutoSync: () => autoSync.maybeAutoSync(),
    dispose: () => {
      service.dispose();
      throttle.dispose();
    },
  };
}
