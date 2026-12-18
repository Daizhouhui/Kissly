import type { ProviderId } from '../types';
import {
  isProviderCoolingDown,
  providerCooldownRemainingMs,
} from './requestGate';

/**
 * A-2: 翻译自动链的候选引擎健康规划。
 *
 * 把「跳过冷却中的引擎 / 全部冷却时等最早恢复的那个」从 translateTexts 里
 * 抽出来，便于独立单测；实际发请求前仍会实时再看一次冷却状态。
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

export type ProviderFallbackNotice = {
  from: ProviderId;
  to: ProviderId;
  reason: 'cooling' | 'failed';
  at: number;
};

let pendingFallbackNotice: ProviderFallbackNotice | null = null;

/** F-05：自动链实际发生降级（冷却跳过或失败切换）时记录一次轻提示。 */
export function recordProviderFallback(
  from: ProviderId,
  to: ProviderId,
  reason: ProviderFallbackNotice['reason'],
  now = Date.now()
): void {
  if (from === to) return;
  pendingFallbackNotice = { from, to, reason, at: now };
}

/** 取走最近一次降级提示（过期自动丢弃，保证只提示一次）。 */
export function consumeProviderFallbackNotice(
  now = Date.now(),
  maxAgeMs = 20000
): ProviderFallbackNotice | null {
  const notice = pendingFallbackNotice;
  pendingFallbackNotice = null;
  if (!notice || now - notice.at > maxAgeMs) return null;
  return notice;
}

export function resetProviderFallbackNotice(): void {
  pendingFallbackNotice = null;
}

export function planProviderAttempts(
  providers: ProviderId[],
  deps: ProviderHealthDeps = {}
): { attempts: ProviderAttempt[]; waitMs: number } {
  const isCooling = deps.isCooling ?? isProviderCoolingDown;
  const cooldownRemainingMs =
    deps.cooldownRemainingMs ?? providerCooldownRemainingMs;

  const attempts: ProviderAttempt[] = providers.map((provider) => ({
    provider,
    cooling: isCooling(provider),
    cooldownRemainingMs: Math.max(0, cooldownRemainingMs(provider)),
  }));

  const allCooling =
    attempts.length > 0 && attempts.every((attempt) => attempt.cooling);
  if (!allCooling) return { attempts, waitMs: 0 };

  const waitMs = Math.min(
    ...attempts.map((attempt) => attempt.cooldownRemainingMs)
  );
  return { attempts, waitMs: Math.max(0, waitMs) };
}