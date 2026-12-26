import type { KeyValueStore } from '@/src/core/foundation';
import type { AppKey } from '@/src/app/i18n/i18nFacade';

/**
 * Player quality preference (Captain ruling G2: belongs to the settings area,
 * keeps the legacy KV key `playerQualityPref` so the player module and older
 * data stay compatible). The frozen settings registry has no such key yet, so
 * this facade is the single read/write point until settings adds it.
 */
export const QUALITY_PREF_KEY = 'playerQualityPref';

export type QualityPref =
  | 'auto'
  | 'highres'
  | 'hd2880'
  | 'hd2160'
  | 'hd1440'
  | 'hd1080'
  | 'hd720'
  | 'large'
  | 'medium'
  | 'small'
  | 'tiny';

export const QUALITY_FIXED_OPTIONS: ReadonlyArray<{ value: QualityPref; labelKey: AppKey }> = [
  { value: 'auto', labelKey: 'settings.qualityAuto' },
  { value: 'highres', labelKey: 'settings.qualityHighres' },
  { value: 'hd2160', labelKey: 'settings.qualityHd2160' },
  { value: 'hd1440', labelKey: 'settings.qualityHd1440' },
  { value: 'hd1080', labelKey: 'settings.qualityHd1080' },
  { value: 'hd720', labelKey: 'settings.qualityHd720' },
  { value: 'large', labelKey: 'settings.qualityLarge' },
  { value: 'medium', labelKey: 'settings.qualityMedium' },
  { value: 'small', labelKey: 'settings.qualitySmall' },
  { value: 'tiny', labelKey: 'settings.qualityTiny' },
];

const VALID_PREFS = new Set<string>(QUALITY_FIXED_OPTIONS.map((option) => option.value));

export function isQualityPref(value: unknown): value is QualityPref {
  return typeof value === 'string' && VALID_PREFS.has(value);
}

export async function loadQualityPref(kv: KeyValueStore): Promise<QualityPref> {
  try {
    const saved = await kv.get<unknown>(QUALITY_PREF_KEY);
    return isQualityPref(saved) ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

export async function saveQualityPref(kv: KeyValueStore, pref: QualityPref): Promise<boolean> {
  if (!isQualityPref(pref)) return false;
  try {
    await kv.set(QUALITY_PREF_KEY, pref);
    return true;
  } catch {
    return false;
  }
}
