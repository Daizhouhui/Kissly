import { DEFAULT_SETTINGS } from './defaults';
import { normalizeSettings } from './settingsNormalize';
import type { Settings } from './types';

export type SettingsImportError =
  | 'invalid-json'
  | 'invalid-format'
  | 'invalid-settings';

export type SettingsImportResult =
  | { ok: true; settings: Settings }
  | { ok: false; error: SettingsImportError };

const MAX_IMPORT_CHARS = 2_000_000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  // Cross-realm safe: accepts plain objects created in another JS context
  // (defaults module / vm tests) but rejects class instances and arrays.
  return proto === null || Object.getPrototypeOf(proto) === null;
}

/**
 * Merge imported values onto defaults while only following keys that exist in
 * the current Settings schema. Unknown keys (including __proto__/constructor)
 * are ignored instead of being copied into the persisted store.
 */
function mergeKnownSettings(
  base: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base };
  for (const key of Object.keys(base)) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
    const incoming = patch[key];
    const current = base[key];
    if (isPlainObject(current) && isPlainObject(incoming)) {
      result[key] = mergeKnownSettings(current, incoming);
    } else if (incoming !== undefined) {
      result[key] = incoming;
    }
  }
  return result;
}

/**
 * Parse an exported `kissly-settings.json` backup.
 * Secrets never live in this file; any password field injected by hand is
 * stripped and the store keeps the current device's WebDAV password.
 */
export function parseSettingsImport(raw: string): SettingsImportResult {
  if (typeof raw !== 'string' || raw.length > MAX_IMPORT_CHARS) {
    return { ok: false, error: 'invalid-format' };
  }
  let parsedRoot: unknown;
  try {
    parsedRoot = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, error: 'invalid-json' };
  }
  if (!isPlainObject(parsedRoot)) {
    return { ok: false, error: 'invalid-format' };
  }
  if (parsedRoot.app !== 'Kissly' || !isPlainObject(parsedRoot.settings)) {
    return { ok: false, error: 'invalid-format' };
  }
  const incomingSettings = parsedRoot.settings;
  const knownKeys = Object.keys(DEFAULT_SETTINGS).filter((key) =>
    Object.prototype.hasOwnProperty.call(incomingSettings, key)
  );
  if (!knownKeys.length) {
    return { ok: false, error: 'invalid-settings' };
  }

  const merged = mergeKnownSettings(
    DEFAULT_SETTINGS as unknown as Record<string, unknown>,
    incomingSettings
  );
  const webdav = merged.webdav;
  if (isPlainObject(webdav)) {
    merged.webdav = { ...webdav, password: '' };
  }
  const settings = normalizeSettings(merged as unknown as Settings);
  return {
    ok: true,
    settings: {
      ...settings,
      webdav: { ...settings.webdav, password: '' },
    },
  };
}