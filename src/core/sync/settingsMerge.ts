import type { KeyValueStore } from '../foundation';
import { SETTINGS_SYNCED_KEYS, type Settings } from '../settings';
import type { SettingsFile, SettingsStamps, SyncSettings } from './types';

/**
 * Only the language pair travels. It is the one setting whose loss is felt on
 * a new device (the user has to pick all three dropdowns again), while every
 * other setting is either device-bound (subtitle size, keep-awake, default tab,
 * layout), engine-bound (provider order, models, OpenAI endpoints) or
 * meaningless on a second device (`designVersion`). Subtitle styling in
 * particular must follow the screen, not the account.
 *
 * `theme`, `themeAccent` and `webdav` were never in this list: looks are
 * local and the WebDAV block holds connection settings and credentials.
 */
export const SYNCED_SETTING_KEYS = SETTINGS_SYNCED_KEYS;

export type SyncedSettingKey = (typeof SYNCED_SETTING_KEYS)[number];

export function isSyncedSettingKey(key: string): key is SyncedSettingKey {
  return (SYNCED_SETTING_KEYS as readonly string[]).includes(key);
}

function equalValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => equalValue(item, b[index]));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const aKeys = Object.keys(a as Record<string, unknown>);
    const bKeys = Object.keys(b as Record<string, unknown>);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key) =>
      equalValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    );
  }
  return false;
}

/**
 * Top-level settings whose value really changed. `patchSettings` bumps only
 * these stamps, so changing the theme no longer makes every setting newer than
 * the other device's copy.
 */
export function changedSettingKeys(previous: Settings, next: Settings): (keyof Settings)[] {
  const keys = new Set<string>([...Object.keys(previous), ...Object.keys(next)]);
  const changed: (keyof Settings)[] = [];
  for (const key of keys) {
    if (
      !equalValue(
        (previous as unknown as Record<string, unknown>)[key],
        (next as unknown as Record<string, unknown>)[key],
      )
    ) {
      changed.push(key as keyof Settings);
    }
  }
  return changed;
}

export function stampsForAllKeys(updatedAt: number): SettingsStamps {
  const at = Number(updatedAt) || 0;
  const stamps: SettingsStamps = {};
  for (const key of SYNCED_SETTING_KEYS) stamps[key] = at;
  return stamps;
}

/**
 * Missing stamps come from a version-1 file (one timestamp for the whole file)
 * or from a key that did not exist yet. A missing key on a v2 file falls back
 * to 0 so the local value wins instead of being silently overwritten.
 */
export function normalizeStamps(
  stamps: SettingsStamps | undefined,
  fallback: number,
): SettingsStamps {
  const result: SettingsStamps = {};
  for (const key of SYNCED_SETTING_KEYS) {
    const stamp = Number(stamps?.[key]);
    result[key] = Number.isFinite(stamp) && stamp > 0 ? stamp : Number(fallback) || 0;
  }
  return result;
}

export function pickSyncedSettings(settings: Settings): SyncSettings {
  const result: Record<string, unknown> = {};
  for (const key of SYNCED_SETTING_KEYS) {
    result[key] = settings[key];
  }
  return result as unknown as SyncSettings;
}

export type MergedSettings = {
  /** Local settings with every newer remote value applied. */
  settings: Settings;
  /** Per-key newest timestamp after the merge. */
  stamps: SettingsStamps;
  /** Newest stamp across all keys (payload `updatedAt`). */
  updatedAt: number;
  /** Keys whose value was taken from the remote file. */
  fromRemote: SyncedSettingKey[];
};

/**
 * Key-level last-writer-wins merge.
 *
 * Version 1 files only carry one `updatedAt`, so every key is treated as
 * written at that moment. Version 2 files carry a stamp per key, which lets two
 * devices edit different settings without either copy being wiped.
 */
export function mergeSettings(
  local: Settings,
  localStamps: SettingsStamps | undefined,
  localUpdatedAt: number,
  remote: Partial<Settings> | undefined,
  remoteStamps: SettingsStamps | undefined,
  remoteUpdatedAt: number,
): MergedSettings {
  const localHasStamps = !!localStamps && Object.keys(localStamps).length > 0;
  const localNormalized = normalizeStamps(localStamps, localHasStamps ? 0 : localUpdatedAt);
  const remoteNormalized = remote
    ? normalizeStamps(remoteStamps, remoteStamps ? 0 : Number(remoteUpdatedAt) || 0)
    : undefined;

  const settings = { ...local } as Settings;
  const stamps: SettingsStamps = { ...localNormalized };
  const fromRemote: SyncedSettingKey[] = [];

  for (const key of SYNCED_SETTING_KEYS) {
    const hasRemote =
      !!remote && Object.prototype.hasOwnProperty.call(remote, key) && remote[key] !== undefined;
    const localStamp = localNormalized[key] ?? 0;
    const remoteStamp = remoteNormalized?.[key] ?? 0;
    if (hasRemote && remoteStamp > localStamp) {
      const remoteValue = (remote as unknown as Record<string, unknown>)[key];
      if (!equalValue((settings as unknown as Record<string, unknown>)[key], remoteValue)) {
        fromRemote.push(key);
      }
      (settings as unknown as Record<string, unknown>)[key] = remoteValue;
      stamps[key] = remoteStamp;
    } else {
      stamps[key] = localStamp;
    }
  }

  let updatedAt = 0;
  for (const key of SYNCED_SETTING_KEYS) {
    updatedAt = Math.max(updatedAt, Number(stamps[key]) || 0);
  }
  updatedAt = Math.max(updatedAt, Number(localUpdatedAt) || 0);

  return { settings, stamps, updatedAt, fromRemote };
}

/** True when the merged file differs from what is already on the server. */
export function settingsFileChanged(
  payload: { updatedAt: number; stamps?: SettingsStamps; settings: Partial<Settings> },
  remote: SettingsFile | undefined | null,
): boolean {
  if (!remote?.settings) return true;
  const payloadStamps = payload.stamps ?? {};
  for (const key of SYNCED_SETTING_KEYS) {
    if (!equalValue(payload.settings[key], remote.settings[key])) return true;
  }
  const remoteNormalized = normalizeStamps(
    remote.stamps,
    Number(remote.version) >= 2 ? 0 : Number(remote.updatedAt) || 0,
  );
  return SYNCED_SETTING_KEYS.some(
    (key) => (Number(payloadStamps[key]) || 0) !== (Number(remoteNormalized[key]) || 0),
  );
}

/**
 * Local-only persistence seam for the settings sync metadata. The WebDAV
 * `settings.json` format and key names are unchanged.
 */
export const SETTINGS_SYNC_META_KEY = 'appShell.settingsSyncMeta.v1';
const LEGACY_SETTINGS_STAMPS_KEY = 'appShell.settingsSyncStamps.v1';
const LEGACY_SETTINGS_UPDATED_AT_KEY = 'appShell.settingsSyncUpdatedAt.v1';

export type SettingsSyncMeta = {
  stamps: SettingsStamps;
  updatedAt: number;
};

/**
 * Normalize the per-key stamps and the file-level timestamp together. The
 * persisted `updatedAt` is always the newest stamp (or a newer legacy file
 * timestamp), so the two can never drift apart after a partial write, which
 * otherwise breaks the LWW comparison on the next sync.
 */
export function normalizeSettingsMeta(
  stamps: SettingsStamps | undefined,
  updatedAt: number,
): SettingsSyncMeta {
  const normalizedStamps: SettingsStamps = {};
  let maxStamp = 0;
  for (const key of SYNCED_SETTING_KEYS) {
    const stamp = Number(stamps?.[key]);
    if (!Number.isFinite(stamp) || stamp <= 0) continue;
    normalizedStamps[key] = stamp;
    maxStamp = Math.max(maxStamp, stamp);
  }
  const legacyUpdatedAt = Number(updatedAt);
  const normalizedUpdatedAt =
    Number.isFinite(legacyUpdatedAt) && legacyUpdatedAt > 0
      ? Math.max(maxStamp, legacyUpdatedAt)
      : maxStamp;
  return { stamps: normalizedStamps, updatedAt: normalizedUpdatedAt };
}

/**
 * Read the merged settings snapshot metadata. The combined record wins; it
 * falls back to the two legacy keys for installs that ran an older migration.
 */
export async function readSettingsSyncMeta(kv: KeyValueStore): Promise<SettingsSyncMeta> {
  const combined = await kv.get<SettingsSyncMeta>(SETTINGS_SYNC_META_KEY);
  if (combined && typeof combined === 'object' && !Array.isArray(combined)) {
    return normalizeSettingsMeta(combined.stamps, combined.updatedAt ?? 0);
  }
  const legacyStamps = await kv.get<SettingsStamps>(LEGACY_SETTINGS_STAMPS_KEY);
  const legacyUpdatedAt = await kv.get<number>(LEGACY_SETTINGS_UPDATED_AT_KEY);
  return normalizeSettingsMeta(legacyStamps, legacyUpdatedAt ?? 0);
}

/**
 * Persist stamps and `updatedAt` as a single KV record. AsyncStorage has no
 * multi-key batch write, so one record keeps the metadata internally atomic:
 * either the whole metadata lands or the caller sees the storage error and can
 * retry on the next sync instead of leaving a split stamps/updatedAt pair.
 */
export async function writeSettingsSyncMeta(
  kv: KeyValueStore,
  meta: SettingsSyncMeta,
): Promise<void> {
  await kv.set(SETTINGS_SYNC_META_KEY, normalizeSettingsMeta(meta.stamps, meta.updatedAt));
}
