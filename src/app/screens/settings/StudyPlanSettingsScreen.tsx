import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import {
  formatReminderTime,
  isValidReminderTime,
  nextReminderAt,
  parseReminderTime,
} from '@/src/core/learning';
import { useI18n } from '@/src/app/i18n/useI18n';
import { settingsStore, useSettings } from '@/src/app/runtime/services';
import {
  getDailyReminderScheduled,
  syncDailyReminder,
} from '@/src/app/notifications/dailyReminder';
import { presentError } from '@/src/app/errors/presentError';
import { formatDateTime } from '@/src/app/format';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import { AppButton, Card, FormField, SettingSwitchRow } from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

export default function StudyPlanSettingsScreen() {
  const { t, lang } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const [timeInput, setTimeInput] = useState(settings.dailyReminderTime);
  const [timeError, setTimeError] = useState('');
  const [scheduled, setScheduled] = useState(false);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void getDailyReminderScheduled().then(setScheduled);
    }, []),
  );

  const patch = async (
    value: Partial<{
      dailyReminderEnabled: boolean;
      dailyReminderTime: string;
    }>,
  ) => {
    const result = await settingsStore.patch(value);
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
      return false;
    }
    return true;
  };

  const applyReminder = async (enabled: boolean, time: string) => {
    const result = await syncDailyReminder(enabled, time, lang);
    if (result.status === 'scheduled') {
      setScheduled(true);
      toast.success(t('settings.studyPlanScheduledToast', { time: formatReminderTime(result) }));
    } else if (result.status === 'disabled') {
      setScheduled(false);
      toast.info(t('settings.studyPlanDisabledToast'));
    } else if (result.status === 'denied') {
      setScheduled(false);
      toast.info(t('settings.studyPlanDeniedToast'));
    } else {
      setScheduled(false);
      toast.error(t('settings.studyPlanFailedToast', { message: result.message }));
    }
  };

  const toggleReminder = async (value: boolean) => {
    setBusy(true);
    const saved = await patch({ dailyReminderEnabled: value });
    if (saved) await applyReminder(value, settings.dailyReminderTime);
    setBusy(false);
  };

  const saveTime = async () => {
    const trimmed = timeInput.trim();
    if (!isValidReminderTime(trimmed)) {
      setTimeError(t('settings.studyPlanBadTime'));
      return;
    }
    setTimeError('');
    setBusy(true);
    const normalized = formatReminderTime(parseReminderTime(trimmed));
    const saved = await patch({ dailyReminderTime: normalized });
    if (saved) {
      setTimeInput(normalized);
      toast.success(t('settings.studyPlanTimeSaved'));
      if (settings.dailyReminderEnabled) await applyReminder(true, normalized);
    }
    setBusy(false);
  };

  const nextAt = settings.dailyReminderEnabled ? nextReminderAt(settings.dailyReminderTime) : 0;

  return (
    <SettingsScaffold title={t('settings.studyPlanTitle')}>
      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
        {t('settings.studyPlanReminderSection')}
      </Text>
      <Card style={styles.card}>
        <SettingSwitchRow
          label={t('settings.studyPlanReminderTitle')}
          description={t('settings.studyPlanReminderHint')}
          value={settings.dailyReminderEnabled}
          icon="notifications-outline"
          iconTone="primary"
          onValueChange={(value) => void toggleReminder(value)}
        />
        <View style={styles.timeBlock}>
          <View style={styles.timeRow}>
            <FormField
              label={t('settings.studyPlanReminderTime')}
              value={timeInput}
              onChangeText={(value) => {
                setTimeInput(value);
                setTimeError('');
              }}
              placeholder="20:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              accessibilityLabel={t('a11y.timeField')}
              error={timeError || undefined}
              containerStyle={styles.timeField}
              inputStyle={styles.timeInput}
            />
            <AppButton
              label={t('settings.studyPlanSaveTime')}
              tone="secondary"
              compact
              busy={busy}
              onPress={() => void saveTime()}
              accessibilityLabel={t('a11y.saveTime')}
            />
          </View>
          <Text style={[styles.statusText, { color: theme.colors.textSecondary }]}>
            {settings.dailyReminderEnabled
              ? scheduled && nextAt > 0
                ? t('settings.studyPlanScheduled', { time: formatDateTime(nextAt, lang) })
                : t('settings.studyPlanWaitingPermission')
              : t('settings.studyPlanDisabledToast')}
          </Text>
        </View>
      </Card>
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  groupTitle: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  card: { paddingVertical: 2, marginBottom: 4 },
  timeBlock: { paddingVertical: 10, paddingHorizontal: 4, gap: 8 },
  timeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8 },
  timeField: { flex: 1, minWidth: 120, maxWidth: 180 },
  timeInput: {
    textAlign: 'center',
    fontWeight: FONT_WEIGHT.semibold,
    fontVariant: ['tabular-nums'],
  },
  statusText: TYPE_SCALE.fieldHelper,
});
