/**
 * Fallback adapter for the sync module (plan §2).
 *
 * The new sync entry `src/core/sync/facade.ts` only exports `createSyncFacade`,
 * while the WebDAV settings page and the root wiring also need the transport,
 * config resolution, profile repository and settings import helpers. Until the
 * sync barrel re-exports them, this adapter is the single place that reaches
 * into the module's public files. Reported as a facade gap to the Captain.
 */
export { createSyncFacade, type SyncFacade, type SyncFacadeOptions } from '@/src/core/sync/facade';
export { createWebDavTransport, type WebDavTransport } from '@/src/core/sync/transport';
export { resolveWebdavConfig, validateWebdavConfig } from '@/src/core/sync/config';
export {
  WEBDAV_PROFILES_STORAGE_KEY,
  WEBDAV_PROVIDERS,
  createWebdavProfileRepository,
  findMatchingWebdavProfile,
  findWebdavProvider,
  newWebdavProfileId,
  normalizeServerUrl,
  normalizeWebdavProfiles,
  providerCopy,
  upsertWebdavProfile,
  webdavProfileNameFor,
  type WebdavProfileRepository,
  type WebdavProvider,
  type WebdavSavedProfile,
} from '@/src/core/sync/profiles';
export { parseSettingsImport, type SettingsImportResult } from '@/src/core/sync/settingsImport';
export type {
  SettingsSnapshot,
  SettingsStamps,
  SyncAdapter,
  SyncState,
  SyncStatus,
  SyncSummary,
  SyncTransport,
} from '@/src/core/sync/types';
