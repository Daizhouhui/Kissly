import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  createAsyncKeyValueStore,
  createHttpClient,
  createLogger,
  createSecretsService,
  LEGACY_STORAGE_NAMESPACE,
  type HttpClient,
  type KeyValueStore,
  type Logger,
  type SecretsService,
} from '../../core/foundation';
import { createSecureStoreAdapter } from '../../core/foundation/secure-store-adapter';

export type PlayerRuntime = {
  kv: KeyValueStore;
  secrets: SecretsService;
  http: HttpClient;
  logger: Logger;
};

let shared: PlayerRuntime | null = null;

/**
 * Process-wide runtime for the player: the same `kissmobile:` KV namespace,
 * SecureStore secrets, HTTP client and logger used by the rest of the app.
 */
export function getPlayerRuntime(): PlayerRuntime {
  if (shared) return shared;
  const logger = createLogger({ scope: 'player' });
  const kv = createAsyncKeyValueStore({
    backend: AsyncStorage,
    namespace: LEGACY_STORAGE_NAMESPACE,
    logger,
  });
  const secrets = createSecretsService(createSecureStoreAdapter(), logger);
  const http = createHttpClient({ logger });
  shared = { kv, secrets, http, logger };
  return shared;
}
