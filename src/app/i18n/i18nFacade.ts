import {
  CORE_MESSAGES,
  i18n,
  interpolate,
  normalizeInterfaceLang,
  reportMissingKey,
  subscribeMissingKey,
  takeMissingKeyReports,
  type InterfaceLang,
  type InterpolationVars,
  type MissingKeyFallback,
  type MissingKeyReport,
  type TranslationKey,
} from '@/src/core/foundation';
import { setRuntimeLang } from '@/src/core/i18n';
import zhCN, { type AppKey as AppDictionaryKey } from './dictionaries/zh-CN.dictionary';
import zhTW from './dictionaries/zh-TW.dictionary';
import enUS from './dictionaries/en-US.dictionary';

export type AppKey = AppDictionaryKey | TranslationKey;

export {
  subscribeMissingKey,
  takeMissingKeyReports,
  type MissingKeyFallback,
  type MissingKeyReport,
};

const APP_DICTS: Record<InterfaceLang, Record<string, string>> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  'en-US': enUS,
};

let activeLang: InterfaceLang = 'zh-CN';

export function setActiveLanguage(value: unknown): InterfaceLang {
  activeLang = normalizeInterfaceLang(value);
  i18n.setLanguage(activeLang);
  // Legacy core modules (relative time, http errors, channel copy) read the
  // source-text translator; keep its runtime language in lockstep with the
  // app/foundation catalogs.
  setRuntimeLang(activeLang);
  return activeLang;
}

export function getActiveLanguage(): InterfaceLang {
  return activeLang;
}

const DEFAULT_LANG: InterfaceLang = 'zh-CN';

export function translateApp(lang: InterfaceLang, key: AppKey, vars?: InterpolationVars): string {
  const appCurrent = APP_DICTS[lang][key];
  if (typeof appCurrent === 'string') return interpolate(appCurrent, vars);
  const coreCurrent = CORE_MESSAGES[lang][key as TranslationKey];
  if (typeof coreCurrent === 'string') return interpolate(coreCurrent, vars);
  const appDefault = APP_DICTS[DEFAULT_LANG][key];
  if (typeof appDefault === 'string') {
    reportMissingKey({ lang, key, fallback: 'fallback-lang', resolvedTo: appDefault });
    return interpolate(appDefault, vars);
  }
  const coreDefault = CORE_MESSAGES[DEFAULT_LANG][key as TranslationKey];
  if (typeof coreDefault === 'string') {
    reportMissingKey({ lang, key, fallback: 'fallback-lang', resolvedTo: coreDefault });
    return interpolate(coreDefault, vars);
  }
  reportMissingKey({ lang, key, fallback: 'absent', resolvedTo: '' });
  return '';
}

export function t(key: AppKey, vars?: InterpolationVars): string {
  return translateApp(activeLang, key, vars);
}

export function tIn(lang: string | undefined, key: AppKey, vars?: InterpolationVars): string {
  return translateApp(normalizeInterfaceLang(lang ?? activeLang), key, vars);
}
