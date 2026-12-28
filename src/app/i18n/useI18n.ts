import { useMemo } from 'react';
import {
  normalizeInterfaceLang,
  type InterfaceLang,
  type InterpolationVars,
} from '@/src/core/foundation';
import { useSetting } from '@/src/app/runtime/services';
import { translateApp, type AppKey } from './i18nFacade';

export type I18nHook = {
  lang: InterfaceLang;
  t: (key: AppKey, vars?: InterpolationVars) => string;
};

export function useI18n(): I18nHook {
  const raw = useSetting('interfaceLang');
  const lang = normalizeInterfaceLang(raw);
  return useMemo(
    () => ({
      lang,
      t: (key: AppKey, vars?: InterpolationVars) => translateApp(lang, key, vars),
    }),
    [lang],
  );
}
