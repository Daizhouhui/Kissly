import { useEffect, useMemo, useState } from 'react';
import { resolveTitleTranslationState, shouldTranslateTitles } from '@/src/core/library';
import { settingsStore, titleTranslation, useSetting } from '@/src/app/runtime/services';

export type TranslatedTitles = {
  map: Record<string, string>;
  mode: 'none' | 'bilingual' | 'translation';
};

export function useTranslatedTitles(titles: string[]): TranslatedTitles {
  const translateTitles = useSetting('translateTitles');
  const titleTranslationMode = useSetting('titleTranslationMode');
  const targetLang = useSetting('targetLang');
  const provider = useSetting('provider');
  const state = resolveTitleTranslationState({ translateTitles, titleTranslationMode });
  const key = titles.join('\u0001');
  const [map, setMap] = useState<Record<string, string>>({});

  useEffect(() => {
    const settings = settingsStore.getSnapshot().settings;
    if (!state.effective || !shouldTranslateTitles(settings) || !titles.length) {
      setMap({});
      return;
    }
    let active = true;
    void titleTranslation.translateTitles(titles, settings).then((result) => {
      if (!active || !result.ok) return;
      const next: Record<string, string> = {};
      titles.forEach((title, index) => {
        const translated = result.value[index];
        if (translated && translated !== title) next[title] = translated;
      });
      setMap(next);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state.effective, state.mode, targetLang, provider, titleTranslationMode]);

  const mode = state.effective ? state.mode : 'none';
  return useMemo(() => ({ map, mode }), [map, mode]);
}

export function displayTitle(
  title: string,
  translated: TranslatedTitles,
): { primary: string; secondary?: string } {
  const translatedTitle = translated.map[title];
  if (!translatedTitle || translated.mode === 'none') return { primary: title };
  if (translated.mode === 'translation') return { primary: translatedTitle, secondary: title };
  return { primary: title, secondary: translatedTitle };
}
