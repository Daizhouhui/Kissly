import {
  AppError,
  systemClock,
  type Clock,
  type HttpClient,
  type Logger,
  type SecretsService,
} from '../../foundation';
import type { ProviderId } from '../../settings';
import { resolveRequestTimeoutMs } from '../constants';
import type { ProviderGate } from '../providerGate';
import type { TranslateOptions, TranslationSettings } from '../types';

export type EngineDeps = {
  http: HttpClient;
  gate: ProviderGate;
  secrets: SecretsService;
  getSettings: () => TranslationSettings;
  clock?: Clock;
  logger?: Logger;
  google2ApiKey?: string;
  systemBridge?: SystemTranslateBridge;
};

export type SystemTranslateBridge = {
  isAvailable(): Promise<boolean>;
  prepare(source: string, target: string): Promise<void>;
  translate(texts: string[], source: string, target: string, timeoutMs: number): Promise<string[]>;
};

export function resolveEngineTimeout(
  settings: TranslationSettings,
  opts: TranslateOptions,
): number {
  return opts.timeoutMs ?? resolveRequestTimeoutMs(settings);
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  clock: Clock = systemClock,
  message = 'Operation timed out',
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = clock.setTimeout(
      () => {
        if (settled) return;
        settled = true;
        reject(AppError.network(message, { code: 'ETIMEDOUT', retryable: true }));
      },
      Math.max(1, ms),
    );
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clock.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        clock.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function waitMs(ms: number, clock: Clock = systemClock): Promise<void> {
  return new Promise((resolve) => {
    clock.setTimeout(resolve, Math.max(0, ms));
  });
}

export function splitByBudget<T extends { text: string }>(
  items: T[],
  maxItems: number,
  maxChars: number,
): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let chars = 0;
  for (const item of items) {
    if (current.length >= maxItems || (current.length && chars + item.text.length > maxChars)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(item);
    chars += item.text.length;
  }
  if (current.length) batches.push(current);
  return batches;
}

export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

export function providerLabel(provider: ProviderId): string {
  switch (provider) {
    case 'microsoft':
      return 'Microsoft';
    case 'google':
      return 'Google';
    case 'google2':
      return 'Google backup';
    case 'system':
      return 'On-device';
    case 'deepseek':
      return 'DeepSeek';
    case 'siliconflow':
      return 'SiliconFlow';
    case 'openrouter':
      return 'OpenRouter';
    case 'openai':
      return 'OpenAI compatible';
    default:
      return 'Auto';
  }
}
