import { useMemo } from 'react';
import {
  getSettingDescriptor,
  searchSettings,
  searchableSettingDescriptors,
  type SettingSection,
  type SettingsKey,
} from '@/src/core/settings';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useSettings } from '@/src/app/runtime/services';
import { formatSettingValue } from './formatSettingValue';
import { settingsRouteFor } from './settingsRoutes';

const SECTION_KEYS: Record<SettingSection, AppKey> = {
  general: 'settings.sectionGeneral',
  languages: 'settings.sectionLanguages',
  translation: 'settings.sectionTranslation',
  subtitle: 'settings.sectionSubtitle',
  appearance: 'settings.sectionAppearance',
  playback: 'settings.sectionPlayback',
  voice: 'settings.sectionVoice',
  learning: 'settings.sectionLearning',
  sync: 'settings.sectionSync',
  advanced: 'settings.sectionAdvanced',
  internal: 'settings.sectionInternal',
};

export type SettingsSearchItem = {
  key: SettingsKey;
  label: string;
  sectionLabel: string;
  valueLabel: string;
  route: string;
  score: number;
};

export function useSettingsSearch(query: string): SettingsSearchItem[] {
  const { t } = useI18n();
  const settings = useSettings((value) => value);

  const labels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const descriptor of searchableSettingDescriptors()) {
      map[descriptor.labelKey] = t(descriptor.labelKey);
    }
    return map;
  }, [t]);

  return useMemo(() => {
    const results = searchSettings(query, labels);
    return results.map((result) => {
      const descriptor = getSettingDescriptor(result.key);
      return {
        key: result.key,
        label: t(result.labelKey),
        sectionLabel: t(SECTION_KEYS[descriptor.section]),
        valueLabel: formatSettingValue(result.key, settings, t),
        route: settingsRouteFor(result.key),
        score: result.score,
      };
    });
  }, [labels, query, settings, t]);
}
