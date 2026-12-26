import { DESIGN_VERSION } from './defaults';
import { normalizeSettings } from './normalize';
import { stabilizeSettings } from './stabilize';
import type { Settings } from './types';

export { DESIGN_VERSION };

export function migrateSettingsForDesign(previousDesign: number, settings: Settings): Settings {
  const next = { ...settings };
  return { ...next, designVersion: DESIGN_VERSION };
}

export function resolveSettings(raw: unknown, previous?: Settings): Settings {
  const source = raw as Partial<Settings> | undefined;
  const storedDesign =
    typeof source?.designVersion === 'number' && Number.isFinite(source.designVersion)
      ? source.designVersion
      : 0;
  const migrated =
    storedDesign < DESIGN_VERSION
      ? migrateSettingsForDesign(storedDesign, {
          ...normalizeSettings(raw),
          designVersion: storedDesign,
        })
      : undefined;
  const normalized = normalizeSettings(migrated ?? raw);
  return previous ? stabilizeSettings(previous, normalized) : normalized;
}
