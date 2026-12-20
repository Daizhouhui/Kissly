import { useMemo } from 'react';

import { normalizeInterfaceLang, setRuntimeLang, t, trIn } from '../core/i18n';
import { useAppStore } from '../core/store';

export function useI18n() {
  const interfaceLang = useAppStore((state) => state.settings.interfaceLang);
  const lang = normalizeInterfaceLang(interfaceLang);
  // 让模块级/辅助组件中使用的 tr() 与本组件订阅保持同一语言。
  setRuntimeLang(lang);
  return useMemo(
    () => ({
      lang,
      t: (key: string, fallback?: string) => t(lang, key, fallback),
      tr: (source: string, vars?: Record<string, string | number>) => trIn(lang, source, vars),
    }),
    [lang]
  );
}