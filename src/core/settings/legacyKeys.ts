import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { PLAYER_QUALITY_PREF_VALUES } from './defaults';
import type { PlayerQualityPref } from './types';

/**
 * Legacy AsyncStorage keys that are not part of the Settings object but whose
 * ownership and reuse policy must be explicit before the old app files are
 * deleted. Logical keys are stored through the foundation KV adapter, which
 * adds the `kissmobile:` namespace (for example `kissmobile:playerQualityPref`).
 */

export const PLAYER_QUALITY_PREF_STORAGE_KEY = 'playerQualityPref';
export const SEARCH_HISTORY_STORAGE_KEY = 'search-history';
export const SELF_CHECK_STORAGE_KEY = 'diag:self-check';

export type LegacyStorageKeyOwner = 'settings' | 'app-shell';
export type LegacyStorageKeyPolicy = 'migrate-to-settings' | 'reuse-same-key';

export type LegacyStorageKeyDescriptor = {
  key: string;
  owner: LegacyStorageKeyOwner;
  policy: LegacyStorageKeyPolicy;
  shape: string;
  note: string;
};

export const LEGACY_STORAGE_KEYS: readonly LegacyStorageKeyDescriptor[] = [
  {
    key: PLAYER_QUALITY_PREF_STORAGE_KEY,
    owner: 'settings',
    policy: 'migrate-to-settings',
    shape: 'PlayerQualityPref string',
    note: 'Legacy kissmobile:playerQualityPref; read into settings.playerQualityPref when the settings field is absent, old key kept for rollback.',
  },
  {
    key: SEARCH_HISTORY_STORAGE_KEY,
    owner: 'app-shell',
    policy: 'reuse-same-key',
    shape: 'string[]',
    note: 'Add-subscription search history; app-shell reads and writes the same kissmobile:search-history key, no migration.',
  },
  {
    key: SELF_CHECK_STORAGE_KEY,
    owner: 'app-shell',
    policy: 'reuse-same-key',
    shape: 'diagnostic record',
    note: 'Self-check storage round-trip key; app-shell reuses the same kissmobile:diag:self-check key, no migration.',
  },
];

export function isPlayerQualityPref(value: unknown): value is PlayerQualityPref {
  return (
    typeof value === 'string' && (PLAYER_QUALITY_PREF_VALUES as readonly string[]).includes(value)
  );
}

export async function readLegacyPlayerQualityPref(
  kv: KeyValueStore,
  logger?: Logger,
): Promise<PlayerQualityPref | null> {
  try {
    const value = await kv.get<unknown>(PLAYER_QUALITY_PREF_STORAGE_KEY);
    return isPlayerQualityPref(value) ? value : null;
  } catch (error) {
    logger?.warn(
      'legacy playerQualityPref read failed',
      { key: PLAYER_QUALITY_PREF_STORAGE_KEY },
      error,
    );
    return null;
  }
}

/**
 * Seeds `playerQualityPref` from the legacy KV key only when the stored
 * settings object does not already carry a valid value. Returns the input
 * unchanged otherwise so explicit settings always win.
 */
export function applyLegacyPlayerQualityPref(raw: unknown, legacy: unknown): unknown {
  if (!isPlayerQualityPref(legacy)) return raw;
  if (raw === undefined || raw === null) return { playerQualityPref: legacy };
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const record = raw as Record<string, unknown>;
    if (isPlayerQualityPref(record.playerQualityPref)) return raw;
    return { ...record, playerQualityPref: legacy };
  }
  return raw;
}
