import {
  i18n,
  interpolate,
  reportMissingKey,
  type InterfaceLang,
  type InterpolationVars,
} from '../../core/foundation';
import { ZH_CN, type PlayerMessageKey } from './i18n.zh-CN';
import { ZH_TW } from './i18n.zh-TW';
import { EN_US } from './i18n.en-US';

export type { PlayerMessageKey };

const CATALOG: Record<InterfaceLang, Record<PlayerMessageKey, string>> = {
  'zh-CN': ZH_CN,
  'zh-TW': ZH_TW,
  'en-US': EN_US,
};

export function playerT(key: PlayerMessageKey, vars?: InterpolationVars): string {
  const lang = i18n.language;
  const current = CATALOG[lang]?.[key];
  if (current !== undefined) return interpolate(current, vars);
  const fallback = ZH_CN[key];
  if (fallback !== undefined) {
    reportMissingKey({ lang, key, fallback: 'fallback-lang', resolvedTo: fallback });
    return interpolate(fallback, vars);
  }
  reportMissingKey({ lang, key, fallback: 'absent', resolvedTo: '' });
  return '';
}

export function playerMessageKeys(): PlayerMessageKey[] {
  return Object.keys(ZH_CN) as PlayerMessageKey[];
}
