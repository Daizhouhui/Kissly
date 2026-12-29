import {
  AppError,
  systemClock,
  type Clock,
  type Logger,
  type TimerHandle,
} from '../foundation';
import type { ProviderId } from '../settings';
import { errorRetryAfterMs, errorStatus } from './errors';

/**
 * Per-provider throttle for translation HTTP calls only. Captions, covers and
 * video metadata requests must never queue behind a subtitle batch.
 *
 * maxInFlight / minIntervalMs are global per provider (not per session), so
 * switching videos cannot reset the limiter.
 */
export type ProviderGateConfig = {
  maxInFlight: number;
  minIntervalMs: number;
  cooldownMs: number;
};

const GATE_CONFIG: Record<ProviderId, ProviderGateConfig> = {
  auto: { maxInFlight: 2, minIntervalMs: 150, cooldownMs: 5000 },
  google: { maxInFlight: 2, minIntervalMs: 200, cooldownMs: 5000 },
  google2: { maxInFlight: 2, minIntervalMs: 150, cooldownMs: 5000 },
  microsoft: { maxInFlight: 2, minIntervalMs: 100, cooldownMs: 3000 },
  deepseek: { maxInFlight: 2, minIntervalMs: 100, cooldownMs: 2000 },
  siliconflow: { maxInFlight: 2, minIntervalMs: 100, cooldownMs: 2000 },
  openrouter: { maxInFlight: 2, minIntervalMs: 100, cooldownMs: 2000 },
  openai: { maxInFlight: 2, minIntervalMs: 100, cooldownMs: 2000 },
  system: { maxInFlight: 2, minIntervalMs: 0, cooldownMs: 0 },
};

export const MAX_COOLDOWN_MS = 30000;

export function providerGateConfig(provider: ProviderId): ProviderGateConfig {
  return GATE_CONFIG[provider] ?? GATE_CONFIG.google2;
}

export type ProviderGateSnapshot = {
  inFlight: number;
  waiting: number;
  lastStartAt: number;
  cooldownUntil: number;
};

export type ProviderHealthSnapshot = {
  provider: ProviderId;
  cooling: boolean;
  cooldownRemainingMs: number;
  inFlight: number;
  waiting: number;
  lastStartAt: number;
};

export type ProviderGate = {
  withProviderGate<T>(
    provider: ProviderId,
    fn: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T>;
  cooldownRemainingMs(provider: ProviderId, now?: number): number;
  isCoolingDown(provider: ProviderId, now?: number): boolean;
  snapshot(provider: ProviderId): ProviderGateSnapshot;
  listHealth(providers: ProviderId[], now?: number): ProviderHealthSnapshot[];
  reset(): void;
};

type GateWaiter = {
  resolve: () => void;
  reject: (error: AppError) => void;
  off: () => void;
};

type GateState = {
  inFlight: number;
  lastStartAt: number;
  cooldownUntil: number;
  waiters: GateWaiter[];
  timer: TimerHandle | null;
};

function cancelledGateError(): AppError {
  return AppError.cancelled('Translation gate acquisition cancelled', {
    code: 'GATE_CANCELLED',
  });
}

/** Parse `Retry-After` (seconds or an HTTP date). Returns milliseconds. */
export function parseRetryAfterMs(value: unknown, now = Date.now()): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const trimmed = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Math.max(0, Number(trimmed) * 1000);
  }
  const date = Date.parse(trimmed);
  if (!Number.isNaN(date)) return Math.max(0, date - now);
  return null;
}

function headerValue(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null;
  const getter = (headers as { get?: (key: string) => string | null }).get;
  if (typeof getter === 'function') return getter(name);
  const record = headers as Record<string, unknown>;
  const direct = record[name] ?? record[name.toLowerCase()];
  return typeof direct === 'string' ? direct : null;
}

function cooldownFromResult(
  result: unknown,
  config: ProviderGateConfig,
  now: number,
): number | null {
  const response = result as { status?: number; headers?: unknown } | null | undefined;
  if (!response || response.status !== 429) return null;
  const retryAfter = parseRetryAfterMs(headerValue(response.headers, 'retry-after'), now);
  return retryAfter ?? config.cooldownMs;
}

function cooldownFromError(error: unknown, config: ProviderGateConfig): number | null {
  if (errorStatus(error) !== 429) return null;
  return errorRetryAfterMs(error) ?? config.cooldownMs;
}

export function createProviderGate(
  options: { clock?: Clock; logger?: Logger; enabled?: boolean } = {},
): ProviderGate {
  const clock = options.clock ?? systemClock;
  const enabled = options.enabled ?? true;
  const states = new Map<ProviderId, GateState>();

  const stateFor = (provider: ProviderId): GateState => {
    let state = states.get(provider);
    if (!state) {
      state = {
        inFlight: 0,
        lastStartAt: 0,
        cooldownUntil: 0,
        waiters: [],
        timer: null,
      };
      states.set(provider, state);
    }
    return state;
  };

  const pump = (provider: ProviderId): void => {
    const state = stateFor(provider);
    const config = providerGateConfig(provider);
    if (state.timer || !state.waiters.length) return;

    const now = clock.now();
    const readyAt = Math.max(state.cooldownUntil, state.lastStartAt + config.minIntervalMs);
    if (now < readyAt) {
      state.timer = clock.setTimeout(
        () => {
          state.timer = null;
          pump(provider);
        },
        Math.max(1, readyAt - now),
      );
      return;
    }
    if (state.inFlight >= config.maxInFlight) {
      // A finishing request calls pump() again on release.
      return;
    }

    const waiter = state.waiters.shift();
    if (!waiter) return;
    waiter.off();
    state.inFlight += 1;
    state.lastStartAt = now;
    waiter.resolve();
    // Fill the next slot after the minimum interval.
    pump(provider);
  };

  const acquire = (provider: ProviderId, signal?: AbortSignal): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      const state = stateFor(provider);
      const waiter: GateWaiter = {
        resolve,
        reject,
        off: () => undefined,
      };
      const onAbort = () => {
        const index = state.waiters.indexOf(waiter);
        if (index >= 0) state.waiters.splice(index, 1);
        waiter.off();
        reject(cancelledGateError());
      };
      if (signal) {
        if (signal.aborted) {
          reject(cancelledGateError());
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
        waiter.off = () => signal.removeEventListener('abort', onAbort);
      }
      state.waiters.push(waiter);
      pump(provider);
    });

  const release = (provider: ProviderId): void => {
    const state = stateFor(provider);
    state.inFlight = Math.max(0, state.inFlight - 1);
    pump(provider);
  };

  const setCooldown = (provider: ProviderId, ms: number | null): void => {
    if (ms == null) return;
    const state = stateFor(provider);
    const delay = Math.min(MAX_COOLDOWN_MS, Math.max(0, ms));
    if (!delay) return;
    state.cooldownUntil = Math.max(state.cooldownUntil, clock.now() + delay);
    pump(provider);
  };

  const cooldownRemainingMs = (provider: ProviderId, now = clock.now()): number => {
    if (!enabled) return 0;
    const state = states.get(provider);
    if (!state) return 0;
    return Math.max(0, state.cooldownUntil - now);
  };

  const snapshot = (provider: ProviderId): ProviderGateSnapshot => {
    const state = stateFor(provider);
    return {
      inFlight: state.inFlight,
      waiting: state.waiters.length,
      lastStartAt: state.lastStartAt,
      cooldownUntil: state.cooldownUntil,
    };
  };

  return {
    async withProviderGate<T>(
      provider: ProviderId,
      fn: () => Promise<T>,
      signal?: AbortSignal,
    ): Promise<T> {
      if (!enabled) return fn();
      const config = providerGateConfig(provider);
      await acquire(provider, signal);
      try {
        const result = await fn();
        if (typeof result === 'object' && result !== null) {
          setCooldown(provider, cooldownFromResult(result, config, clock.now()));
        }
        return result;
      } catch (error) {
        setCooldown(provider, cooldownFromError(error, config));
        throw error;
      } finally {
        release(provider);
      }
    },
    cooldownRemainingMs,
    isCoolingDown(provider, now) {
      return cooldownRemainingMs(provider, now) > 0;
    },
    snapshot,
    listHealth(providers, now = clock.now()) {
      return providers.map((provider) => {
        const state = snapshot(provider);
        const remaining = cooldownRemainingMs(provider, now);
        return {
          provider,
          cooling: remaining > 0,
          cooldownRemainingMs: remaining,
          inFlight: state.inFlight,
          waiting: state.waiting,
          lastStartAt: state.lastStartAt,
        };
      });
    },
    reset() {
      for (const state of states.values()) {
        if (state.timer !== null) clock.clearTimeout(state.timer);
        for (const waiter of state.waiters) {
          waiter.off();
          waiter.reject(cancelledGateError());
        }
      }
      states.clear();
    },
  };
}
