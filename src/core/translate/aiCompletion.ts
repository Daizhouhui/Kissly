import { AppError, ok, systemClock, type Result } from '../foundation';
import { getActiveOpenAiKey } from './apiKeys';
import { resolveWordDetailProviderOrder } from './autoOrder';
import { resolveRequestTimeoutMs } from './constants';
import { toTranslationError } from './errors';
import {
  aiRawCompletion,
  deepseekConfig,
  openaiConfig,
  openrouterConfig,
  siliconflowConfig,
  type AiConfig,
} from './engines/ai';
import type { EngineDeps } from './engines/shared';
import { activeOpenAiProfile } from './openaiEndpoints';
import type { AiProviderId, TranslationSettings } from './types';

export type AiCompletionRequest = {
  system: string;
  user: string;
  temperature?: number;
  /** Provider order; defaults to the word-detail order (explicit AI first). */
  providerOrder?: readonly AiProviderId[];
};

export type AiCompletion = {
  complete(request: AiCompletionRequest): Promise<Result<string, AppError>>;
  hasProvider(providerOrder?: readonly AiProviderId[]): Promise<boolean>;
};

async function resolveConfig(
  provider: AiProviderId,
  deps: EngineDeps,
  settings: TranslationSettings,
  timeoutMs: number,
): Promise<Result<AiConfig, AppError>> {
  try {
    if (provider === 'openai') {
      const key = await getActiveOpenAiKey(deps.secrets, settings);
      if (!key) {
        return {
          ok: false,
          error: AppError.auth('OpenAI API key is missing', { code: 'MISSING_API_KEY' }),
        };
      }
      const profile = activeOpenAiProfile(settings);
      return ok(openaiConfig(key, profile.baseUrl, profile.model, timeoutMs));
    }
    const key = await deps.secrets.getSecret(provider);
    if (!key) {
      return {
        ok: false,
        error: AppError.auth(`${provider} API key is missing`, { code: 'MISSING_API_KEY' }),
      };
    }
    if (provider === 'deepseek') {
      return ok(deepseekConfig(key, settings.deepseekModel, timeoutMs, settings.deepseekThinking));
    }
    if (provider === 'siliconflow') {
      return ok(siliconflowConfig(key, settings.siliconflowModel, timeoutMs));
    }
    return ok(openrouterConfig(key, settings.openrouterModel, timeoutMs));
  } catch (error) {
    return { ok: false, error: toTranslationError(error) };
  }
}

/**
 * Shared AI completion helper for features outside the translation session
 * (AI segmentation, word detail). It resolves provider keys through the
 * injected SecretsService and shares the translation provider gate so paid
 * calls stay throttled and observable.
 */
export function createAiCompletion(deps: EngineDeps): AiCompletion {
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger;

  const orderFor = (
    settings: TranslationSettings,
    providerOrder?: readonly AiProviderId[],
  ): readonly AiProviderId[] => providerOrder ?? resolveWordDetailProviderOrder(settings);

  const findConfig = async (
    order: readonly AiProviderId[],
    settings: TranslationSettings,
    timeoutMs: number,
  ): Promise<Result<AiConfig, AppError>> => {
    let lastError: AppError | null = null;
    for (const provider of order) {
      const result = await resolveConfig(provider, deps, settings, timeoutMs);
      if (result.ok) return result;
      lastError = result.error;
      if (result.error.code !== 'MISSING_API_KEY') {
        logger?.debug('AI provider config unavailable', {
          provider,
          code: result.error.code,
        });
      }
    }
    return {
      ok: false,
      error:
        lastError ??
        AppError.auth('No AI provider is configured', { code: 'NO_AI_PROVIDER' }),
    };
  };

  return {
    async complete(request) {
      const settings = deps.getSettings();
      const order = orderFor(settings, request.providerOrder);
      if (!order.length) {
        return {
          ok: false,
          error: AppError.auth('No AI provider is configured', { code: 'NO_AI_PROVIDER' }),
        };
      }
      const timeoutMs = resolveRequestTimeoutMs(settings);
      const config = await findConfig(order, settings, timeoutMs);
      if (!config.ok) return config;
      return aiRawCompletion(
        config.value,
        request.system,
        request.user,
        request.temperature ?? 0.1,
        { http: deps.http, gate: deps.gate, clock, logger },
      );
    },

    async hasProvider(providerOrder) {
      const settings = deps.getSettings();
      const order = orderFor(settings, providerOrder);
      if (!order.length) return false;
      const timeoutMs = resolveRequestTimeoutMs(settings);
      const config = await findConfig(order, settings, timeoutMs);
      return config.ok;
    },
  };
}
