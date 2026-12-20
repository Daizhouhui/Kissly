import { tr } from './i18n';
import { loadJson, saveJson } from './storage';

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

export const QUALITY_PREF_KEY = 'playerQualityPref';
export const QUALITY_OPTIONS_KEY = 'playerQualityOptions';

export type QualityOptions = {
  /** 如果当前已经是高清质量且首选也是高清，则不再改动视频质量 */
  keepIfAlreadyHigh: boolean;
  /** 仅更改播放机的质量一次，之后不再反复纠正 */
  changeOnce: boolean;
  /** 允许播放机自适应提升到比首选更高的质量 */
  allowHigherQuality: boolean;
  /** 首选质量不可用时，自动选择下一个最高可用质量 */
  fallbackNextBest: boolean;
  /** 允许播放机使用高于 30FPS 的帧率 */
  allowHighFps: boolean;
};

export const DEFAULT_QUALITY_OPTIONS: QualityOptions = {
  keepIfAlreadyHigh: false,
  changeOnce: false,
  allowHigherQuality: false,
  fallbackNextBest: false,
  allowHighFps: true,
};

export function normalizeQualityOptions(value: unknown): QualityOptions {
  const source = (value && typeof value === 'object' ? value : {}) as Partial<QualityOptions>;
  const next = { ...DEFAULT_QUALITY_OPTIONS };
  (Object.keys(DEFAULT_QUALITY_OPTIONS) as (keyof QualityOptions)[]).forEach((key) => {
    if (typeof source[key] === 'boolean') next[key] = source[key] as boolean;
  });
  return next;
}

export async function loadQualityOptions(): Promise<QualityOptions> {
  try {
    const saved = await loadJson<unknown>(QUALITY_OPTIONS_KEY, DEFAULT_QUALITY_OPTIONS);
    return normalizeQualityOptions(saved);
  } catch {
    return { ...DEFAULT_QUALITY_OPTIONS };
  }
}

export async function saveQualityOptions(options: QualityOptions): Promise<void> {
  try {
    await saveJson(QUALITY_OPTIONS_KEY, normalizeQualityOptions(options));
  } catch {}
}

/** 「我的 → 视频画质」里可选的全局固定档位；播放页临时切换只展示当前视频可用档位。 */
// 顺序与播放设置分组一致：前 2 项为首选，接着 3 项为高清质量，其余为标清质量。
export const QUALITY_FIXED_OPTIONS: { value: QualityPref; label: string }[] = [
  { value: 'auto', label: '自动' },
  { value: 'highres', label: '最高清晰度' },
  { value: 'hd2160', label: '高清2160p' },
  { value: 'hd1440', label: '高清1440p' },
  { value: 'hd1080', label: '高清1080p' },
  { value: 'hd720', label: '准高清720P' },
  { value: 'large', label: '大(480p)' },
  { value: 'medium', label: '中(360p)' },
  { value: 'small', label: '小(240p)' },
  { value: 'tiny', label: '超小(144p)' },
];

export function qualityFixedOptionLabel(pref: QualityPref): string {
  return tr(QUALITY_FIXED_OPTIONS.find((option) => option.value === pref)?.label || '自动');
}

/** RN 侧偏好值 → 展示文案。highres 归并到 4K（YouTube 的 4K+ 档）。 */
export const QUALITY_PREF_LABELS: Record<QualityPref, string> = {
  auto: '自动',
  highres: '最高清晰度',
  hd2880: '5K',
  hd2160: '4K',
  hd1440: '2K',
  hd1080: '1080P',
  hd720: '720P',
  large: '480P',
  medium: '360P',
  small: '240P',
  tiny: '144P',
};

/** YouTube getPlaybackQuality() 返回值 → 当前播放画质文案。 */
export const QUALITY_ACTUAL_LABELS: Record<string, string> = {
  highres: '4K+',
  hd2880: '5K',
  hd2160: '4K',
  hd1440: '2K',
  hd1080: '1080P',
  hd720: '720P',
  large: '480P',
  medium: '360P',
  small: '240P',
  tiny: '144P',
};

const VALID_PREFS = new Set<string>(Object.keys(QUALITY_PREF_LABELS));

export function isQualityPref(value: unknown): value is QualityPref {
  return typeof value === 'string' && VALID_PREFS.has(value);
}

/** 把 YouTube 原生质量名归并成我们的偏好值（highres 4K+ 视为 4K）。 */
export function prefFromYouTubeLevel(level: string): QualityPref | null {
  const normalized = String(level || '').trim();
  if (!normalized || normalized === 'auto' || normalized === 'default') return null;
  return isQualityPref(normalized) && normalized !== 'auto' ? normalized : null;
}

export function qualityLabelForPref(pref: QualityPref): string {
  return pref === 'auto' ? tr('自动') : tr(QUALITY_PREF_LABELS[pref]);
}

export function qualityLabelForActual(actual: string | null | undefined): string {
  const key = String(actual || '').trim();
  if (!key) return tr('自动');
  return tr(QUALITY_ACTUAL_LABELS[key] || QUALITY_PREF_LABELS[key as QualityPref] || '自动');
}

/** 播放页只展示 360P 及以上画质，更低档位基本用不到。 */
const OPTION_ORDER: QualityPref[] = [
  'highres',
  'hd2880',
  'hd2160',
  'hd1440',
  'hd1080',
  'hd720',
  'large',
  'medium',
];

/** 根据当前视频可用清晰度生成播放页选项（高→低，去重；不含「自动」）。 */
export function availableQualityOptions(
  levels: string[] | null | undefined
): { value: QualityPref; label: string }[] {
  const present = new Set<QualityPref>();
  for (const raw of levels || []) {
    const pref = prefFromYouTubeLevel(raw);
    if (pref) present.add(pref);
  }
  const seenLabels = new Set<string>();
  const options: { value: QualityPref; label: string }[] = [];
  for (const pref of OPTION_ORDER) {
    if (!present.has(pref)) continue;
    const label = tr(QUALITY_PREF_LABELS[pref]);
    if (seenLabels.has(label)) continue;
    seenLabels.add(label);
    options.push({ value: pref, label });
  }
  return options;
}

export async function loadQualityPref(): Promise<QualityPref> {
  try {
    const saved = await loadJson<unknown>(QUALITY_PREF_KEY, 'auto');
    return isQualityPref(saved) ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

export async function saveQualityPref(pref: QualityPref): Promise<void> {
  if (!isQualityPref(pref)) return;
  try {
    await saveJson(QUALITY_PREF_KEY, pref);
  } catch {}
}

/** 把隐藏播放器上报的 available levels 同步给 RN（供后续固定画质设置页使用）。 */
export function normalizeAvailableLevels(levels: unknown): string[] {
  if (!Array.isArray(levels)) return [];
  return levels
    .map((item) => String(item || '').trim())
    .filter((item) => item && item !== 'auto' && item !== 'default');
}