import type { KeyValueStore } from '../../core/foundation';
import {
  AUTO_QUALITY_ORDER,
  QUALITY_HEIGHTS,
  QUALITY_OPTION_ORDER,
  QUALITY_PREF_KEY,
} from '../bridge/constants';
import { isQualityPref } from '../bridge/protocol';
import type { QualityPref } from '../bridge/types';
import { playerT, type PlayerMessageKey } from '../i18n';

export type { QualityPref };
export { isQualityPref };

export const QUALITY_PREF_LABELS: Record<QualityPref, PlayerMessageKey> = {
  auto: 'quality.auto',
  highres: 'quality.highres',
  hd2880: 'quality.hd2880',
  hd2160: 'quality.hd2160',
  hd1440: 'quality.hd1440',
  hd1080: 'quality.hd1080',
  hd720: 'quality.hd720',
  large: 'quality.large',
  medium: 'quality.medium',
  small: 'quality.small',
  tiny: 'quality.tiny',
};

export const QUALITY_ACTUAL_LABELS: Record<string, PlayerMessageKey> = {
  highres: 'quality.actualHighres',
  hd2880: 'quality.hd2880',
  hd2160: 'quality.hd2160',
  hd1440: 'quality.hd1440',
  hd1080: 'quality.hd1080',
  hd720: 'quality.hd720',
  large: 'quality.large',
  medium: 'quality.medium',
  small: 'quality.small',
  tiny: 'quality.tiny',
};

export const QUALITY_FIXED_OPTIONS: { value: QualityPref; labelKey: PlayerMessageKey }[] = [
  { value: 'auto', labelKey: 'quality.globalAuto' },
  { value: 'highres', labelKey: 'quality.globalHighres' },
  { value: 'hd2160', labelKey: 'quality.globalHd2160' },
  { value: 'hd1440', labelKey: 'quality.globalHd1440' },
  { value: 'hd1080', labelKey: 'quality.globalHd1080' },
  { value: 'hd720', labelKey: 'quality.globalHd720' },
  { value: 'large', labelKey: 'quality.globalLarge' },
  { value: 'medium', labelKey: 'quality.globalMedium' },
  { value: 'small', labelKey: 'quality.globalSmall' },
  { value: 'tiny', labelKey: 'quality.globalTiny' },
];

export function qualityHeight(level: string): number {
  if (!level) return 0;
  if (level === 'highres') return QUALITY_HEIGHTS.highres;
  return QUALITY_HEIGHTS[level as QualityPref] ?? 0;
}

export function prefFromYouTubeLevel(level: string): QualityPref | null {
  const normalized = String(level ?? '')
    .trim()
    .toLowerCase();
  if (!normalized || normalized === 'auto' || normalized === 'default') return null;
  return isQualityPref(normalized) && normalized !== 'auto' ? normalized : null;
}

export function qualityLabelForPref(pref: QualityPref): string {
  return playerT(QUALITY_PREF_LABELS[pref] ?? 'quality.auto');
}

export function qualityLabelForActual(actual: string | null | undefined): string {
  const key = String(actual ?? '')
    .trim()
    .toLowerCase();
  if (!key) return playerT('quality.auto');
  const labelKey = QUALITY_ACTUAL_LABELS[key] ?? QUALITY_PREF_LABELS[key as QualityPref];
  return playerT(labelKey ?? 'quality.auto');
}

export function normalizeAvailableLevels(levels: unknown): string[] {
  if (!Array.isArray(levels)) return [];
  const out: string[] = [];
  for (const item of levels) {
    const value = String(item ?? '')
      .trim()
      .toLowerCase();
    if (!value || value === 'auto' || value === 'default') continue;
    if (!out.includes(value)) out.push(value);
  }
  return out;
}

export function availableQualityOptions(
  levels: string[] | null | undefined,
): { value: QualityPref; label: string }[] {
  const present = new Set<QualityPref>();
  for (const raw of levels ?? []) {
    const pref = prefFromYouTubeLevel(raw);
    if (pref) present.add(pref);
  }
  const seenLabels = new Set<string>();
  const options: { value: QualityPref; label: string }[] = [];
  for (const pref of QUALITY_OPTION_ORDER) {
    if (!present.has(pref)) continue;
    const label = qualityLabelForPref(pref);
    if (seenLabels.has(label)) continue;
    seenLabels.add(label);
    options.push({ value: pref, label });
  }
  return options;
}

export function pickHighestQuality(available: string[]): string {
  let best = '';
  let bestHeight = 0;
  for (const level of available) {
    const height = QUALITY_HEIGHTS[level as QualityPref] ?? 0;
    if (!height) continue;
    if (height > bestHeight) {
      bestHeight = height;
      best = level;
    }
  }
  return best;
}

/**
 * Preferred level when available; otherwise the highest level below it, and
 * only when nothing lower exists the lowest level above it. `highres` means
 * the highest level the current video offers.
 */
export function pickQualityTarget(pref: QualityPref, available: string[]): string {
  const target = QUALITY_HEIGHTS[pref];
  if (!target || !available.length) return '';
  if (pref === 'highres') return pickHighestQuality(available);
  if (available.includes(pref)) return pref;
  const below: { level: string; height: number }[] = [];
  const above: { level: string; height: number }[] = [];
  for (const level of available) {
    const height = QUALITY_HEIGHTS[level as QualityPref] ?? 0;
    if (!height || height === target) continue;
    if (height < target) below.push({ level, height });
    else above.push({ level, height });
  }
  below.sort((a, b) => b.height - a.height);
  above.sort((a, b) => a.height - b.height);
  if (below.length) return below[0].level;
  if (above.length) return above[0].level;
  return '';
}

export type AutoQualityRange = {
  minLevel: string;
  maxLevel: string;
  key: string;
};

/**
 * Auto quality is expressed as a native range so YouTube's own ABR can switch
 * smoothly: lower bound 720p (480p on very low bandwidth), upper bound the
 * highest level the video offers.
 */
export function autoQualityRange(
  available: string[],
  bandwidthBytesPerSec: number,
  videoId = 'pending',
): AutoQualityRange | null {
  const levels = AUTO_QUALITY_ORDER.filter((level) => available.includes(level));
  if (!levels.length) return null;
  const minHeight = bandwidthBytesPerSec > 0 && bandwidthBytesPerSec < 700000 ? 480 : 720;
  let minIdx = 0;
  for (let index = 0; index < levels.length; index += 1) {
    if (qualityHeight(levels[index]) <= minHeight) minIdx = index;
  }
  const minLevel = levels[minIdx];
  const maxLevel = levels[levels.length - 1];
  return { minLevel, maxLevel, key: `${videoId}|${minLevel}|${maxLevel}` };
}

export type QualityStabilityState = { value: string; since: number };

export function nextStableQuality(
  current: string,
  pending: QualityStabilityState,
  incoming: string,
  now: number,
  holdMs: number,
): { state: QualityStabilityState; commit: string | null } {
  const value = String(incoming || '');
  if (!value || value === current) {
    return { state: { value: '', since: 0 }, commit: null };
  }
  if (pending.value !== value) {
    return { state: { value, since: now }, commit: null };
  }
  if (now - pending.since < holdMs) {
    return { state: pending, commit: null };
  }
  return { state: { value: '', since: 0 }, commit: value };
}

/**
 * Reads the quality preference through the settings facade when the settings
 * registry exposes it, falling back to the legacy KV key (D4) until then.
 */
export async function loadQualityPref(kv: KeyValueStore, settings?: unknown): Promise<QualityPref> {
  const record =
    settings && typeof settings === 'object' ? (settings as Record<string, unknown>) : null;
  const fromSettings = record?.playerQualityPref ?? record?.qualityPref;
  if (isQualityPref(fromSettings)) return fromSettings;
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
