import { systemClock, type Clock } from '../foundation';
import type { ProviderId } from '../settings';
import { FALLBACK_NOTICE_MAX_AGE_MS } from './constants';

/**
 * Candidate engine health planning for the translation chain.
 *
 * When every candidate is cooling down, wait for the earliest one to recover;
 * otherwise skip cooling engines and move to the next one instead of queueing
 * behind a cooldown on every batch.
 */
export type ProviderAttempt = {
  provider: ProviderId;
  cooling: boolean;
  cooldownRemainingMs: number;
};

export type ProviderHealthDeps = {
  isCooling?: (provider: ProviderId) => boolean;
  cooldownRemainingMs?: (provider: ProviderId) => number;
};

export function planProviderAttempts(
  providers: ProviderId[],
  deps: ProviderHealthDeps = {},
): { attempts: ProviderAttempt[]; waitMs: number } {
  const isCooling = deps.isCooling ?? (() => false);
  const cooldownRemainingMs = deps.cooldownRemainingMs ?? (() => 0);

  const attempts: ProviderAttempt[] = providers.map((provider) => ({
    provider,
    cooling: isCooling(provider),
    cooldownRemainingMs: Math.max(0, cooldownRemainingMs(provider)),
  }));

  const allCooling = attempts.length > 0 && attempts.every((attempt) => attempt.cooling);
  if (!allCooling) return { attempts, waitMs: 0 };

  const waitMs = Math.min(...attempts.map((attempt) => attempt.cooldownRemainingMs));
  return { attempts, waitMs: Math.max(0, waitMs) };
}

export type ProviderFallbackReason = 'cooling' | 'failed';

export type ProviderFallbackNotice = {
  from: ProviderId;
  to: ProviderId;
  reason: ProviderFallbackReason;
  at: number;
};

export type FallbackNotices = {
  record(from: ProviderId, to: ProviderId, reason: ProviderFallbackReason, now?: number): void;
  consume(now?: number): ProviderFallbackNotice | null;
  reset(): void;
};

/**
 * Records the latest degradation in the translation chain so the UI can show a
 * single lightweight notice. Consuming clears it; stale notices are dropped.
 */
export function createFallbackNotices(
  options: { clock?: Clock; maxAgeMs?: number } = {},
): FallbackNotices {
  const clock = options.clock ?? systemClock;
  const maxAgeMs = options.maxAgeMs ?? FALLBACK_NOTICE_MAX_AGE_MS;
  let pending: ProviderFallbackNotice | null = null;

  return {
    record(from, to, reason, now = clock.now()) {
      if (from === to) return;
      pending = { from, to, reason, at: now };
    },
    consume(now = clock.now()) {
      const notice = pending;
      pending = null;
      if (!notice || now - notice.at > maxAgeMs) return null;
      return notice;
    },
    reset() {
      pending = null;
    },
  };
}
