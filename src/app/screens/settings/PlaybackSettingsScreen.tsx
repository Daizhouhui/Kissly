import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import type { Settings } from '@/src/core/settings';
import { useI18n } from '@/src/app/i18n/useI18n';
import { kv, settingsStore, useSettings } from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import {
  QUALITY_FIXED_OPTIONS,
  QUALITY_PREF_KEY,
  isQualityPref,
  saveQualityPref,
  type QualityPref,
} from '@/src/app/facades/qualityFacade';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import { Card, ChoiceSheet, SettingChoiceRow, SettingSwitchRow } from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

export default function PlaybackSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const quality = settings.playerQualityPref;
  const [qualityOpen, setQualityOpen] = useState(false);
  const qualityTriggerRef = useRef<unknown>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void kv
        .get<unknown>(QUALITY_PREF_KEY)
        .then((saved) => {
          if (cancelled || !isQualityPref(saved)) return;
          if (saved !== settingsStore.getSnapshot().settings.playerQualityPref) {
            void settingsStore.patch({ playerQualityPref: saved });
          }
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, []),
  );

  const patch = async (value: Partial<Settings>) => {
    const result = await settingsStore.patch(value);
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
    }
  };

  const selectQuality = async (value: string) => {
    const next = value as QualityPref;
    const patched = await settingsStore.patch({ playerQualityPref: next });
    const saved = await saveQualityPref(kv, next);
    if (!patched.ok || !saved) {
      toast.error(t('common.saveFailed', { message: t('common.unknownError') }));
    }
  };

  const qualityLabel =
    QUALITY_FIXED_OPTIONS.find((option) => option.value === quality)?.labelKey ??
    'settings.qualityAuto';

  return (
    <SettingsScaffold title={t('settings.playbackTitle')} subtitle={t('settings.playbackSubtitle')}>
      <Card style={styles.card}>
        <SettingChoiceRow
          label={t('settings.quality')}
          description={t('settings.qualityGroupPreferred')}
          valueLabel={t(qualityLabel)}
          icon="film-outline"
          iconTone="primary"
          onPress={() => setQualityOpen(true)}
          last
          triggerRef={qualityTriggerRef}
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.playbackBehavior')}
      </Text>
      <Card style={styles.card}>
        <SettingSwitchRow
          label={t('settings.playerGestures')}
          description={t('settings.playerGesturesDesc')}
          value={settings.playerGestures}
          icon="hand-left-outline"
          onValueChange={(value) => void patch({ playerGestures: value })}
        />
        <SettingSwitchRow
          label={t('settings.keepAwake')}
          description={t('settings.keepAwakeDesc')}
          value={settings.keepAwake}
          icon="sunny-outline"
          onValueChange={(value) => void patch({ keepAwake: value })}
        />
        <SettingSwitchRow
          label={t('settings.hideVideo')}
          description={t('settings.hideVideoDesc')}
          value={settings.subtitle.hideVideo}
          icon="eye-off-outline"
          onValueChange={(value) =>
            void patch({ subtitle: { ...settings.subtitle, hideVideo: value } })
          }
        />
        <SettingSwitchRow
          label={t('settings.hideTitle')}
          description={t('settings.hideTitleDesc')}
          value={settings.subtitle.hideTitle}
          icon="text-outline"
          onValueChange={(value) =>
            void patch({ subtitle: { ...settings.subtitle, hideTitle: value } })
          }
          last
        />
      </Card>

      <ChoiceSheet
        visible={qualityOpen}
        title={t('settings.quality')}
        value={quality}
        options={QUALITY_FIXED_OPTIONS.map((option) => ({
          value: option.value,
          label: t(option.labelKey),
        }))}
        onSelect={(value) => void selectQuality(value)}
        onClose={() => setQualityOpen(false)}
        returnFocusRef={qualityTriggerRef}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 2 },
  groupTitle: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
});
