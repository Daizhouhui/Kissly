import {
  CORE_MESSAGES,
  i18n,
  interpolate,
  normalizeInterfaceLang,
  type InterfaceLang,
  type InterpolationVars,
  type TranslationKey,
} from '@/src/core/foundation';
import { setRuntimeLang } from '@/src/core/i18n';
import zhCN, { type AppKey as AppDictionaryKey } from './dictionaries/zh-CN.dictionary';
import zhTW from './dictionaries/zh-TW.dictionary';
import enUS from './dictionaries/en-US.dictionary';

export type AppKey = AppDictionaryKey | TranslationKey;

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

export function translateApp(lang: InterfaceLang, key: AppKey, vars?: InterpolationVars): string {
  const appValue = APP_DICTS[lang][key];
  if (typeof appValue === 'string') return interpolate(appValue, vars);
  const coreValue = CORE_MESSAGES[lang][key as TranslationKey];
  if (typeof coreValue === 'string') return interpolate(coreValue, vars);
  return String(key);
}

export function t(key: AppKey, vars?: InterpolationVars): string {
  return translateApp(activeLang, key, vars);
}

export function tIn(lang: string | undefined, key: AppKey, vars?: InterpolationVars): string {
  return translateApp(normalizeInterfaceLang(lang ?? activeLang), key, vars);
}
