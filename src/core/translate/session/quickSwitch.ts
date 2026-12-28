import { systemClock, type AppErrorKind, type Clock } from '../../foundation';
import type { ProviderId } from '../../settings';
import { QUICK_SWITCH_RECHECK_MS, QUICK_SWITCH_WAIT_MS } from '../constants';

export type QuickSwitchReason = 'timeout' | 'network' | 'failed';

export type QuickSwitchNotice = {
  from: ProviderId;
  to: ProviderId;
  reason: QuickSwitchReason;
  at: number;
};

export type QuickSwitchOptions = {
  /** Primary engine that may be slow (default: google). */
  primaryProvider?: ProviderId;
  /** Engine used while the primary is slow or unavailable (default: system). */
  fallbackProvider?: ProviderId;
  /** How long a line waits for the primary before switching (default: 3000ms). */
  googleWaitMs?: number;
  /** How long to stay on the fallback before rechecking the primary (default: 2min). */
  recheckMs?: number;
};

export type QuickSwitchSnapshot = {
  mode: 'primary' | 'fallback';
  primaryProvider: ProviderId;
  fallbackProvider: ProviderId;
  switchedAt: number | null;
  notice: QuickSwitchNotice | null;
  lastPrimaryFailureKind: QuickSwitchReason | null;
  nextPrimaryAttemptAt: number;
};

export type QuickSwitchController = {
  readonly primaryProvider: ProviderId;
  readonly fallbackProvider: ProviderId;
  readonly googleWaitMs: number;
  readonly recheckMs: number;
  shouldTryPrimary(now: number): boolean;
  onPrimarySuccess(now: number): void;
  onPrimaryTimeout(now: number): void;
  onPrimaryFailure(now: number, kind: AppErrorKind): void;
  consumeNotice(now?: number): QuickSwitchNotice | null;
  snapshot(now: number): QuickSwitchSnapshot;
  reset(): void;
};

/**
 * Reference-app quick-switch state machine:
 *
 * - A line waits for the primary engine only `googleWaitMs`; on timeout the
 *   video switches to the on-device fallback and a notice is queued, while the
 *   original request keeps running. When it finally answers, the video switches
 *   back to the primary and its lines replace the fallback ones.
 * - After a switch the primary is not retried for `recheckMs` (2 minutes).
 * - A network failure (for example mobile data dropping) switches immediately
 *   and makes the next batch start from the fallback directly.
 */
export function createQuickSwitchController(
  options: QuickSwitchOptions = {},
  clock: Clock = systemClock,
  noticeMaxAgeMs = 20000,
): QuickSwitchController {
  const primaryProvider = options.primaryProvider ?? 'google';
  const fallbackProvider = options.fallbackProvider ?? 'system';
  const googleWaitMs = Math.max(0, options.googleWaitMs ?? QUICK_SWITCH_WAIT_MS);
  const recheckMs = Math.max(0, options.recheckMs ?? QUICK_SWITCH_RECHECK_MS);

  let mode: 'primary' | 'fallback' = 'primary';
  let switchedAt: number | null = null;
  let nextPrimaryAttemptAt = 0;
  let lastPrimaryFailureKind: QuickSwitchReason | null = null;
  let pendingNotice: QuickSwitchNotice | null = null;

  const switchToFallback = (now: number, reason: QuickSwitchReason): void => {
    mode = 'fallback';
    switchedAt = now;
    nextPrimaryAttemptAt = now + recheckMs;
    lastPrimaryFailureKind = reason;
    pendingNotice = { from: primaryProvider, to: fallbackProvider, reason, at: now };
  };

  return {
    primaryProvider,
    fallbackProvider,
    googleWaitMs,
    recheckMs,
    shouldTryPrimary(now) {
      if (mode === 'primary') return true;
      return now >= nextPrimaryAttemptAt;
    },
    onPrimarySuccess() {
      mode = 'primary';
      switchedAt = null;
      nextPrimaryAttemptAt = 0;
      lastPrimaryFailureKind = null;
      pendingNotice = null;
    },
    onPrimaryTimeout(now) {
      switchToFallback(now, 'timeout');
    },
    onPrimaryFailure(now, kind) {
      switchToFallback(now, kind === 'network' ? 'network' : 'failed');
    },
    consumeNotice(now = clock.now()) {
      const notice = pendingNotice;
      pendingNotice = null;
      if (!notice || now - notice.at > noticeMaxAgeMs) return null;
      return notice;
    },
    snapshot(_now) {
      return {
        mode,
        primaryProvider,
        fallbackProvider,
        switchedAt,
        notice: pendingNotice,
        lastPrimaryFailureKind,
        nextPrimaryAttemptAt: mode === 'fallback' ? nextPrimaryAttemptAt : 0,
      };
    },
    reset() {
      mode = 'primary';
      switchedAt = null;
      nextPrimaryAttemptAt = 0;
      lastPrimaryFailureKind = null;
      pendingNotice = null;
    },
  };
}
