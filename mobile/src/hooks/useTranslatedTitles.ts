import { useEffect, useMemo, useRef, useState } from 'react';

import { shouldTranslateTitles } from '../core/feedPolicy';
import { useAppStore } from '../core/store';
import { titleScopeOf } from '../core/titleTranslation';
import { translateTitles } from '../core/translate';
import { VideoItem } from '../core/types';

/**
 * Shared title-translation layer for any VideoItem list.
 * Home feed keeps its pool-level cache; standalone lists (channel timeline,
 * playlist modal) use this hook so they follow the same settings/scope rules.
 */
export function useTranslatedTitles(items: VideoItem[]): VideoItem[] {
  const settings = useAppStore((state) => state.settings);
  const scopeKey = titleScopeOf(settings);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const generationRef = useRef(0);
  const inflightRef = useRef(new Set<string>());

  useEffect(() => {
    generationRef.current += 1;
    inflightRef.current.clear();
    setTranslations((current) => (Object.keys(current).length ? {} : current));
  }, [scopeKey]);

  useEffect(() => {
    if (!shouldTranslateTitles(settings)) return;
    const titles = Array.from(
      new Set(
        items
          .filter((item) => !item.translatedTitle)
          .map((item) => item.title)
          .filter(
            (title) =>
              title &&
              translations[title] === undefined &&
              !inflightRef.current.has(title)
          )
      )
    ).slice(0, 80);
    if (!titles.length) return;

    const generation = generationRef.current;
    titles.forEach((title) => inflightRef.current.add(title));
    translateTitles(titles)
      .then((translated) => {
        if (generation !== generationRef.current) return;
        const next: Record<string, string> = {};
        titles.forEach((title, index) => {
          const value = translated[index];
          if (value) next[title] = value;
        });
        if (Object.keys(next).length) {
          setTranslations((current) => ({ ...current, ...next }));
        }
      })
      .catch(() => {
        // Translation failure must never hide the video list.
      })
      .finally(() => {
        titles.forEach((title) => inflightRef.current.delete(title));
      });
  }, [items, settings, translations]);

  return useMemo(() => {
    if (!shouldTranslateTitles(settings) || !Object.keys(translations).length) {
      return items;
    }
    let changed = false;
    const next = items.map((item) => {
      if (item.translatedTitle) return item;
      const translatedTitle = translations[item.title];
      if (!translatedTitle) return item;
      changed = true;
      return { ...item, translatedTitle };
    });
    return changed ? next : items;
  }, [items, settings, translations]);
}