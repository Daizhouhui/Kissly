import type { KeyValueStore } from '@/src/core/foundation';

export const LEGACY_PERSIST_KEY = 'kissmobile.app';
export const LEGACY_IMPORT_FLAG_KEY = 'appShell.legacyImported.v1';
export const SYNC_STAMPS_KEY = 'appShell.settingsSyncStamps.v1';
export const SYNC_UPDATED_KEY = 'appShell.settingsSyncUpdatedAt.v1';
export const SYNC_STATUS_KEY = 'appShell.syncStatus.v1';

export type LegacyYoutubeStatus = {
  status: 'loggedIn' | 'loggedOut';
  checkedAt: number;
  avatar: string;
};

export type LegacyImportOutcome = { ok: boolean; error?: unknown };

export type LegacyMigrationDeps = {
  readLegacyRaw: () => Promise<string | null>;
  kv: KeyValueStore;
  resolveSettings: (raw: unknown) => unknown;
  importLearning: (raw: unknown) => Promise<LegacyImportOutcome>;
  importSubscriptions: (raw: unknown) => Promise<LegacyImportOutcome>;
  setYoutubeStatus: (status: LegacyYoutubeStatus) => void;
  warn?: (message: string, error?: unknown) => void;
};

export type LegacyMigrationResult = {
  migrated: boolean;
  reason?: 'already-migrated' | 'no-legacy' | 'bad-legacy' | 'import-failed';
  learning?: boolean;
  subscriptions?: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function parseLegacyState(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (isRecord(parsed.state)) return parsed.state;
    return parsed;
  } catch {
    return null;
  }
}

export async function migrateLegacyState(
  deps: LegacyMigrationDeps,
): Promise<LegacyMigrationResult> {
  const { kv } = deps;
  if (await kv.get<unknown>(LEGACY_IMPORT_FLAG_KEY)) {
    return { migrated: false, reason: 'already-migrated' };
  }

  let raw: string | null = null;
  try {
    raw = await deps.readLegacyRaw();
  } catch (error) {
    deps.warn?.('legacy state read failed', error);
    return { migrated: false, reason: 'bad-legacy' };
  }
  if (!raw) return { migrated: false, reason: 'no-legacy' };

  const legacy = parseLegacyState(raw);
  if (!legacy) {
    deps.warn?.('legacy state is not a valid object');
    return { migrated: false, reason: 'bad-legacy' };
  }

  const existingSettings = await kv.get<unknown>('settings');
  if (existingSettings === undefined && isRecord(legacy.settings)) {
    await kv.set('settings', deps.resolveSettings(legacy.settings));
  }

  const [learningResult, subscriptionsResult] = await Promise.all([
    deps.importLearning(legacy).catch((error: unknown) => ({ ok: false, error })),
    deps.importSubscriptions(legacy).catch((error: unknown) => ({ ok: false, error })),
  ]);
  if (!learningResult.ok) deps.warn?.('legacy learning import failed', learningResult.error);
  if (!subscriptionsResult.ok) {
    deps.warn?.('legacy subscriptions import failed', subscriptionsResult.error);
  }

  if (isRecord(legacy.settingsStamps)) {
    await kv.set(SYNC_STAMPS_KEY, legacy.settingsStamps);
  }
  if (typeof legacy.settingsUpdatedAt === 'number' && Number.isFinite(legacy.settingsUpdatedAt)) {
    await kv.set(SYNC_UPDATED_KEY, legacy.settingsUpdatedAt);
  }
  if (
    typeof legacy.lastSyncAt === 'number' &&
    Number.isFinite(legacy.lastSyncAt) &&
    legacy.lastSyncAt > 0
  ) {
    await kv.set(SYNC_STATUS_KEY, { lastSyncAt: legacy.lastSyncAt });
  }
  if (legacy.youtubeLoginStatus === 'loggedIn' || legacy.youtubeLoginStatus === 'loggedOut') {
    deps.setYoutubeStatus({
      status: legacy.youtubeLoginStatus,
      checkedAt:
        typeof legacy.youtubeLoginCheckedAt === 'number' &&
        Number.isFinite(legacy.youtubeLoginCheckedAt)
          ? legacy.youtubeLoginCheckedAt
          : 0,
      avatar: typeof legacy.youtubeAvatar === 'string' ? legacy.youtubeAvatar : '',
    });
  }

  if (!learningResult.ok || !subscriptionsResult.ok) {
    return {
      migrated: false,
      reason: 'import-failed',
      learning: learningResult.ok,
      subscriptions: subscriptionsResult.ok,
    };
  }

  await kv.set(LEGACY_IMPORT_FLAG_KEY, true);
  return { migrated: true, learning: true, subscriptions: true };
}
