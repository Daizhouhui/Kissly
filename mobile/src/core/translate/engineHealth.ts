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