import { useMemo } from 'react';

import { normalizeInterfaceLang, t } from '../core/i18n';
import { useAppStore } from '../core/store';

export function useI18n() {
  const interfaceLang = useAppStore((state) => state.settings.interfaceLang);
  const lang = normalizeInterfaceLang(interfaceLang);
  return useMemo(
    () => ({
      lang,
      t: (key: string, fallback?: string) => t(lang, key, fallback),
    }),
    [lang]
  );
}