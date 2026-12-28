import {
  createLogger,
  createLogBuffer,
  createManualClock,
  createMemoryKeyValueStore,
  createMemorySecretStore,
  createSecretsService,
  type Clock,
  type HttpClient,
  type HttpResponse,
  type Logger,
  type ManualClock,
  type RequestOptions,
} from '../../foundation';
import { DEFAULT_SETTINGS } from '../../settings';
import { createTranslationService, type TranslationService } from '../translation';
import type { RawCue, TranslationSettings } from '../types';

export function makeCues(
  count: number,
  options: { step?: number; text?: (index: number) => string } = {},
): RawCue[] {
  const step = options.step ?? 1;
  const text = options.text ?? ((index: number) => `line${index}`);
  return Array.from({ length: count }, (_, index) => ({
    start: index * step,
    end: (index + 1) * step,
    text: text(index),
  }));
}

export function makeSettings(overrides: Partial<TranslationSettings> = {}): TranslationSettings {
  const base: TranslationSettings = {
    provider: DEFAULT_SETTINGS.provider,
    sourceLang: DEFAULT_SETTINGS.sourceLang,
    targetLang: DEFAULT_SETTINGS.targetLang,
    learningLang: DEFAULT_SETTINGS.learningLang,
    autoFallbackDeepSeek: DEFAULT_SETTINGS.autoFallbackDeepSeek,
    autoFreeOrder: DEFAULT_SETTINGS.autoFreeOrder,
    autoPaidOrder: DEFAULT_SETTINGS.autoPaidOrder,
    deepseekModel: DEFAULT_SETTINGS.deepseekModel,
    deepseekThinking: DEFAULT_SETTINGS.deepseekThinking,
    siliconflowModel: DEFAULT_SETTINGS.siliconflowModel,
    openrouterModel: DEFAULT_SETTINGS.openrouterModel,
    openaiProfiles: DEFAULT_SETTINGS.openaiProfiles,
    openaiProfileId: DEFAULT_SETTINGS.openaiProfileId,
    requestTimeoutMs: DEFAULT_SETTINGS.requestTimeoutMs,
    paidFallbackConfirmed: DEFAULT_SETTINGS.paidFallbackConfirmed,
  };
  return { ...base, ...overrides };
}

export type HttpCall = { url: string; init: RequestOptions };

export function createFakeHttp(
  handler: (url: string, init: RequestOptions) => Promise<HttpResponse> | HttpResponse,
): HttpClient & { calls: HttpCall[] } {
  const calls: HttpCall[] = [];
  return {
    calls,
    async request(url, init) {
      calls.push({ url, init });
      return handler(url, init);
    },
  };
}

export function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): HttpResponse {
  return {
    status,
    headers,
    text: typeof body === 'string' ? body : JSON.stringify(body),
    url: 'https://example.test',
  };
}

export function createTestLogger(): { logger: Logger; buffer: ReturnType<typeof createLogBuffer> } {
  const buffer = createLogBuffer(200);
  const logger = createLogger({ scope: 'translate-test', minLevel: 'debug', buffer });
  return { logger, buffer };
}

export function createFakeSecrets(initial: Record<string, string> = {}) {
  const store = createMemorySecretStore(initial);
  const secrets = createSecretsService(store);
  return { store, secrets };
}

export function createTestService(
  overrides: Partial<Parameters<typeof createTranslationService>[0]> = {},
): {
  service: TranslationService;
  kv: ReturnType<typeof createMemoryKeyValueStore>;
  http: HttpClient & { calls: HttpCall[] };
  clock: Clock;
  logger: Logger;
  buffer: ReturnType<typeof createLogBuffer>;
  secrets: ReturnType<typeof createFakeSecrets>['secrets'];
  settings: TranslationSettings;
} {
  const kv = createMemoryKeyValueStore();
  const http = createFakeHttp(() => jsonResponse([]));
  const clock = createManualClock(1_000_000);
  const { logger, buffer } = createTestLogger();
  const { secrets } = createFakeSecrets();
  const settings = makeSettings();
  const service = createTranslationService({
    http,
    kv,
    secrets,
    getSettings: () => settings,
    clock,
    logger,
    ...overrides,
  });
  return { service, kv, http, clock, logger, buffer, secrets, settings };
}

export async function flushMicrotasks(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

export async function advanceClock(clock: ManualClock, ms: number, step = 25): Promise<void> {
  let remaining = ms;
  while (remaining > 0) {
    const chunk = Math.min(step, remaining);
    clock.advance(chunk);
    remaining -= chunk;
    await flushMicrotasks();
  }
}

export async function runClockUntil(
  clock: ManualClock,
  predicate: () => boolean,
  step = 25,
  maxSteps = 4000,
): Promise<void> {
  for (let index = 0; index < maxSteps && !predicate(); index += 1) {
    clock.advance(step);
    await flushMicrotasks();
  }
  if (!predicate()) throw new Error('runClockUntil timed out');
}

export async function runWithClock<T>(
  clock: ManualClock,
  promise: Promise<T>,
  step = 25,
  maxSteps = 4000,
): Promise<T> {
  let settled = false;
  let value: T | undefined;
  let failure: unknown;
  promise.then(
    (result) => {
      value = result;
      settled = true;
    },
    (error: unknown) => {
      failure = error;
      settled = true;
    },
  );
  await runClockUntil(clock, () => settled, step, maxSteps);
  if (failure !== undefined) throw failure;
  return value as T;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitFor(predicate: () => boolean, timeout = 4000): Promise<void> {
  const startedAt = Date.now();
  while (!predicate()) {
    if (Date.now() - startedAt > timeout) throw new Error('waitFor timed out');
    await sleep(10);
  }
}
