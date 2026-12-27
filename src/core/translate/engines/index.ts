import type { ConcreteProviderId, TranslationEngine } from '../types';
import { createAiEngine } from './ai';
import { createGoogleEngine } from './google';
import { createGoogle2Engine } from './google2';
import { createMicrosoftEngine } from './microsoft';
import { createSystemEngine } from './system';
import type { EngineDeps } from './shared';

export type EngineRegistry = Record<ConcreteProviderId, TranslationEngine>;

export function createEngineRegistry(deps: EngineDeps): EngineRegistry {
  return {
    microsoft: createMicrosoftEngine(deps),
    google: createGoogleEngine(deps),
    google2: createGoogle2Engine(deps),
    system: createSystemEngine(deps),
    deepseek: createAiEngine('deepseek', deps),
    siliconflow: createAiEngine('siliconflow', deps),
    openrouter: createAiEngine('openrouter', deps),
    openai: createAiEngine('openai', deps),
  };
}

export {
  createAiEngine,
  aiTranslate,
  aiRawCompletion,
  deepseekConfig,
  siliconflowConfig,
  openrouterConfig,
  openaiConfig,
} from './ai';
export type { AiConfig, AiRuntimeDeps } from './ai';
export { createGoogleEngine, googleTarget } from './google';
export { createGoogle2Engine, encodeGoogle2Text, decodeGoogle2Text } from './google2';
export { createMicrosoftEngine, microsoftTarget, parseMicrosoftResponse } from './microsoft';
export {
  createSystemEngine,
  isSystemTranslationAvailable,
  prepareSystemLanguagePack,
} from './system';
export { GoogleShapeError, parseBatchResponse, splitBatches } from './googleBatch';
export type { EngineDeps, SystemTranslateBridge } from './shared';
