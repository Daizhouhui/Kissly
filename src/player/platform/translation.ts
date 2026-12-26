import type { HttpClient, KeyValueStore, Logger, SecretsService } from '../../core/foundation';
import type { Settings } from '../../core/settings';
import {
  createTranslationService,
  type TranslationService,
} from '../../core/translate/translation';

export type PlayerTranslationDeps = {
  http: HttpClient;
  kv: KeyValueStore;
  secrets: SecretsService;
  getSettings: () => Settings;
  logger?: Logger;
};

export function createPlayerTranslationService(deps: PlayerTranslationDeps): TranslationService {
  return createTranslationService({
    http: deps.http,
    kv: deps.kv,
    secrets: deps.secrets,
    getSettings: deps.getSettings,
    logger: deps.logger,
  });
}
